const pool = require('../config/database');
const SecurityUtils = require('../utils/security');

/**
 * ReportModel - cross-module aggregates (reports.dashboard)
 */
class ReportModel {
  /**
   * Tenant dashboard summary.
   * Returns: {
   *   today_sales, today_transactions, halkhata_due, stock_items,
   *   low_stock_items, recent_sales[]
   * }
   */
  static async getDashboard(tenantUuid, { recentLimit = 5 } = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }

    // Today's gross sales + transaction count (POS orders)
    const todayRes = await pool.query(
      `SELECT COALESCE(SUM(total_amount), 0)::numeric AS today_sales,
              COUNT(*)::int AS today_transactions
       FROM sales.orders
       WHERE tenant_uuid = $1 AND order_date = CURRENT_DATE
         AND status = 'completed'`,
      [tenantUuid],
    );

    // Halkhata outstanding dues
    const halkhataRes = await pool.query(
      `SELECT COALESCE(SUM(current_balance), 0)::numeric AS halkhata_due
       FROM finance.api_halkhata_customer_balances
       WHERE tenant_uuid = $1 AND current_balance > 0`,
      [tenantUuid],
    );

    // Stock items + low stock count
    const stockRes = await pool.query(
      `SELECT
         COUNT(DISTINCT p.product_uuid)::int AS stock_items,
         COUNT(DISTINCT p.product_uuid
           FILTER (WHERE COALESCE(stock.available_quantity, 0) <= p.alert_quantity))::int AS low_stock_items
       FROM catalog.products p
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(s.available_quantity), 0) AS available_quantity
         FROM inventory.stock s
         WHERE s.tenant_uuid = p.tenant_uuid
           AND s.product_uuid = p.product_uuid
           AND s.variant_uuid IS NULL
       ) stock ON true
       WHERE p.tenant_uuid = $1 AND p.is_active = true`,
      [tenantUuid],
    );

    // Recent sales
    const recentRes = await pool.query(
      `SELECT
         o.order_uuid, o.order_number, o.total_amount::numeric,
         o.status, o.sale_type, o.created_at, o.order_date,
         (SELECT COUNT(oi.id)::int FROM sales.order_items oi WHERE oi.order_uuid = o.order_uuid) AS item_count
       FROM sales.orders o
       WHERE o.tenant_uuid = $1
       ORDER BY o.created_at DESC
       LIMIT $2`,
      [tenantUuid, Number(recentLimit) || 5],
    );

    return {
      today_sales: Number(todayRes.rows[0]?.today_sales) || 0,
      today_transactions: todayRes.rows[0]?.today_transactions || 0,
      halkhata_due: Number(halkhataRes.rows[0]?.halkhata_due) || 0,
      stock_items: stockRes.rows[0]?.stock_items || 0,
      low_stock_items: stockRes.rows[0]?.low_stock_items || 0,
      recent_sales: recentRes.rows,
    };
  }
}

  /**
   * Profit & Loss statement for a date range.
   * Revenue from sales orders, COGS from order_items, expenses from finance.expenses.
   */
  static async getProfitAndLoss(tenantUuid, { startDate, endDate }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID'); err.statusCode = 400; throw err;
    }

    const [revenueRes, expenseRes, topProductsRes] = await Promise.all([
      pool.query(
        `SELECT
           COALESCE(SUM(o.total_amount), 0)::numeric           AS revenue,
           COALESCE(SUM(o.discount_amount), 0)::numeric        AS total_discount,
           COALESCE(SUM(o.tax_amount), 0)::numeric             AS total_tax,
           COALESCE(SUM(oi.cost_price * oi.quantity), 0)::numeric AS cogs,
           COUNT(DISTINCT o.order_uuid)::int                   AS order_count
         FROM sales.orders o
         LEFT JOIN sales.order_items oi ON oi.order_uuid = o.order_uuid
         WHERE o.tenant_uuid = $1
           AND o.order_date BETWEEN $2 AND $3
           AND o.status = 'completed'`,
        [tenantUuid, startDate, endDate],
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(amount), 0)::numeric AS total_expenses,
           COUNT(*)::int                      AS expense_count
         FROM finance.expenses
         WHERE tenant_uuid = $1
           AND expense_date BETWEEN $2 AND $3`,
        [tenantUuid, startDate, endDate],
      ),
      pool.query(
        `SELECT
           p.name AS product_name,
           SUM(oi.quantity)::numeric       AS qty_sold,
           SUM(oi.total_price)::numeric    AS revenue,
           SUM(oi.cost_price * oi.quantity)::numeric AS cogs
         FROM sales.order_items oi
         JOIN catalog.products p ON p.product_uuid = oi.product_uuid
         JOIN sales.orders o ON o.order_uuid = oi.order_uuid
         WHERE o.tenant_uuid = $1
           AND o.order_date BETWEEN $2 AND $3
           AND o.status = 'completed'
         GROUP BY p.product_uuid, p.name
         ORDER BY revenue DESC
         LIMIT 10`,
        [tenantUuid, startDate, endDate],
      ),
    ]);

    const revenue = Number(revenueRes.rows[0]?.revenue) || 0;
    const cogs = Number(revenueRes.rows[0]?.cogs) || 0;
    const grossProfit = revenue - cogs;
    const totalExpenses = Number(expenseRes.rows[0]?.total_expenses) || 0;
    const netProfit = grossProfit - totalExpenses;

    return {
      period: { start_date: startDate, end_date: endDate },
      revenue: { total: revenue, order_count: revenueRes.rows[0]?.order_count || 0, discount: Number(revenueRes.rows[0]?.total_discount) || 0, tax: Number(revenueRes.rows[0]?.total_tax) || 0 },
      cogs,
      gross_profit: grossProfit,
      gross_margin_pct: revenue > 0 ? Math.round((grossProfit / revenue) * 10000) / 100 : 0,
      expenses: { total: totalExpenses, count: expenseRes.rows[0]?.expense_count || 0 },
      net_profit: netProfit,
      net_margin_pct: revenue > 0 ? Math.round((netProfit / revenue) * 10000) / 100 : 0,
      top_products: topProductsRes.rows,
    };
  }

  /**
   * Balance Sheet — assets, liabilities, equity from chart of accounts + general ledger.
   */
  static async getBalanceSheet(tenantUuid, { asOfDate } = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID'); err.statusCode = 400; throw err;
    }
    const date = asOfDate || new Date().toISOString().slice(0, 10);

    const result = await pool.query(
      `SELECT
         coa.account_uuid,
         coa.account_code,
         coa.account_name,
         coa.account_type,
         coa.account_category,
         COALESCE(SUM(gl.debit_amount - gl.credit_amount), 0)::numeric AS balance
       FROM finance.chart_of_accounts coa
       LEFT JOIN finance.general_ledger gl
         ON gl.account_uuid = coa.account_uuid
         AND gl.transaction_date <= $2
       WHERE coa.tenant_uuid = $1 AND coa.is_active = true
       GROUP BY coa.account_uuid, coa.account_code, coa.account_name, coa.account_type, coa.account_category
       ORDER BY coa.account_code`,
      [tenantUuid, date],
    );

    const accounts = result.rows;
    const group = (type) => accounts.filter((a) => a.account_type?.toLowerCase() === type).map((a) => ({ ...a, balance: Number(a.balance) }));

    const assets = group('asset');
    const liabilities = group('liability');
    const equity = group('equity');

    const totalAssets = assets.reduce((s, a) => s + a.balance, 0);
    const totalLiabilities = liabilities.reduce((s, a) => s + Math.abs(a.balance), 0);
    const totalEquity = equity.reduce((s, a) => s + Math.abs(a.balance), 0);

    return {
      as_of_date: date,
      assets: { accounts: assets, total: totalAssets },
      liabilities: { accounts: liabilities, total: totalLiabilities },
      equity: { accounts: equity, total: totalEquity },
      total_liabilities_and_equity: totalLiabilities + totalEquity,
      balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01,
    };
  }

  /**
   * Sales report: by product, customer, or time period.
   */
  static async getSalesReport(tenantUuid, { startDate, endDate, groupBy = 'day', limit = 50 }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID'); err.statusCode = 400; throw err;
    }

    const dateGroupExpr = groupBy === 'month'
      ? `DATE_TRUNC('month', o.order_date)::date`
      : groupBy === 'week'
      ? `DATE_TRUNC('week', o.order_date)::date`
      : `o.order_date`;

    const timeSeriesRes = await pool.query(
      `SELECT
         ${dateGroupExpr} AS period,
         COUNT(DISTINCT o.order_uuid)::int AS order_count,
         COALESCE(SUM(o.total_amount), 0)::numeric AS revenue,
         COALESCE(SUM(oi.cost_price * oi.quantity), 0)::numeric AS cogs
       FROM sales.orders o
       LEFT JOIN sales.order_items oi ON oi.order_uuid = o.order_uuid
       WHERE o.tenant_uuid = $1
         AND o.order_date BETWEEN $2 AND $3
         AND o.status = 'completed'
       GROUP BY 1
       ORDER BY 1
       LIMIT $4`,
      [tenantUuid, startDate, endDate, Number(limit) || 50],
    );

    const byProductRes = await pool.query(
      `SELECT
         p.name AS product_name,
         SUM(oi.quantity)::numeric AS qty_sold,
         COALESCE(SUM(oi.total_price), 0)::numeric AS revenue
       FROM sales.order_items oi
       JOIN catalog.products p ON p.product_uuid = oi.product_uuid
       JOIN sales.orders o ON o.order_uuid = oi.order_uuid
       WHERE o.tenant_uuid = $1
         AND o.order_date BETWEEN $2 AND $3
         AND o.status = 'completed'
       GROUP BY p.product_uuid, p.name
       ORDER BY revenue DESC
       LIMIT 20`,
      [tenantUuid, startDate, endDate],
    );

    return {
      period: { start_date: startDate, end_date: endDate, group_by: groupBy },
      time_series: timeSeriesRes.rows,
      by_product: byProductRes.rows,
    };
  }

  /**
   * Inventory valuation — current stock × cost price per product.
   */
  static async getInventoryValuation(tenantUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID'); err.statusCode = 400; throw err;
    }

    const result = await pool.query(
      `SELECT
         p.name AS product_name,
         p.sku,
         COALESCE(SUM(s.available_quantity), 0)::numeric AS stock_qty,
         p.cost_price::numeric AS unit_cost,
         (COALESCE(SUM(s.available_quantity), 0) * COALESCE(p.cost_price, 0))::numeric AS total_value
       FROM catalog.products p
       LEFT JOIN inventory.stock s ON s.product_uuid = p.product_uuid AND s.tenant_uuid = p.tenant_uuid AND s.variant_uuid IS NULL
       WHERE p.tenant_uuid = $1 AND p.is_active = true
       GROUP BY p.product_uuid, p.name, p.sku, p.cost_price
       HAVING COALESCE(SUM(s.available_quantity), 0) > 0
       ORDER BY total_value DESC`,
      [tenantUuid],
    );

    const rows = result.rows.map((r) => ({ ...r, stock_qty: Number(r.stock_qty), unit_cost: Number(r.unit_cost), total_value: Number(r.total_value) }));
    const totalValue = rows.reduce((s, r) => s + r.total_value, 0);

    return {
      products: rows,
      total_value: totalValue,
      product_count: rows.length,
    };
  }
}

module.exports = ReportModel;

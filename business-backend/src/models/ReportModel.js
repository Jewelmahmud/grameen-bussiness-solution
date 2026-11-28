const pool = require('../config/database');
const SecurityUtils = require('../utils/security');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { assertScope } = require('../utils/businessScope');
const { round2 } = require('../purchasing/purchaseRules');
const {
  previousPeriodRange,
  fillDailySeries,
  addDays,
  growthPct,
} = require('../reports/reportRules');
const CustomerDuesModel = require('./CustomerDuesModel');
const { isSaleSql } = require('../sales/salesDocRules');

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
  static async getDashboard(scope, { recentLimit = 5 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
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
       WHERE tenant_uuid = $1 AND business_uuid = $3 AND order_date = $2::date
         AND status = 'completed'`,
      [tenantUuid, todayInDhaka(), businessUuid],
    );

    // Halkhata outstanding dues: the customer dues ledger of this business (halkhata slice 1)
    const halkhataRes = await pool.query(
      `SELECT COALESCE(SUM(x.due), 0)::numeric AS halkhata_due
       FROM (SELECT ${CustomerDuesModel.dueExpression('tc')} AS due
             FROM sales.tenant_customers tc
             WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2) x
       WHERE x.due > 0`,
      [tenantUuid, businessUuid],
    );

    // Stock items + low stock count
    const stockRes = await pool.query(
      `SELECT
         COUNT(DISTINCT p.product_uuid)::int AS stock_items,
         (COUNT(DISTINCT p.product_uuid)
           FILTER (WHERE COALESCE(stock.available_quantity, 0) <= p.alert_quantity))::int AS low_stock_items
       FROM catalog.products p
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(s.available_quantity), 0) AS available_quantity
         FROM inventory.stock s
         WHERE s.tenant_uuid = p.tenant_uuid
           AND s.business_uuid = p.business_uuid
           AND s.product_uuid = p.product_uuid
           AND s.variant_uuid IS NULL
       ) stock ON true
       WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND p.is_active = true`,
      [tenantUuid, businessUuid],
    );

    // Recent sales
    const recentRes = await pool.query(
      `SELECT
         o.order_uuid, o.order_number, o.total_amount::numeric,
         o.status, o.sale_type, o.created_at, o.order_date::text AS order_date,
         (SELECT COUNT(oi.id)::int FROM sales.order_items oi WHERE oi.order_uuid = o.order_uuid) AS item_count
       FROM sales.orders o
       WHERE o.tenant_uuid = $1 AND o.business_uuid = $3 AND ${isSaleSql('o')}
       ORDER BY o.created_at DESC
       LIMIT $2`,
      [tenantUuid, Number(recentLimit) || 5, businessUuid],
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

  /**
   * Profit & Loss statement for a date range (scoped by business_uuid, uses catalog.products.cost_price).
   */
  static async getProfitAndLoss(scope, { startDate, endDate }) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID'); err.statusCode = 400; throw err;
    }

    const [revenueRes, cogsRes, expenseRes, topProductsRes] = await Promise.all([
      pool.query(
        `SELECT
           COALESCE(SUM(o.total_amount), 0)::numeric    AS revenue,
           COALESCE(SUM(o.discount_amount), 0)::numeric AS total_discount,
           COALESCE(SUM(o.tax_amount), 0)::numeric      AS total_tax,
           COUNT(*)::int                                AS order_count
         FROM sales.orders o
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $4
           AND o.order_date BETWEEN $2::date AND $3::date
           AND o.status = 'completed'`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(COALESCE(p.cost_price, 0) * oi.quantity), 0)::numeric AS cogs
         FROM sales.order_items oi
         JOIN sales.orders o ON o.order_uuid = oi.order_uuid
         LEFT JOIN catalog.products p ON p.product_uuid = oi.product_uuid AND p.tenant_uuid = o.tenant_uuid AND p.business_uuid = o.business_uuid
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $4
           AND o.order_date BETWEEN $2::date AND $3::date
           AND o.status = 'completed'`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(amount), 0)::numeric AS total_expenses,
           COUNT(*)::int                      AS expense_count
         FROM finance.expenses
         WHERE tenant_uuid = $1 AND business_uuid = $4
           AND expense_date BETWEEN $2::date AND $3::date`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT
           p.product_uuid,
           p.name AS product_name,
           COALESCE(c.name, 'অন্যান্য') AS category_name,
           SUM(oi.quantity)::numeric AS qty_sold,
           SUM(oi.total)::numeric    AS revenue,
           SUM(COALESCE(p.cost_price, 0) * oi.quantity)::numeric AS cogs
         FROM sales.order_items oi
         JOIN catalog.products p ON p.product_uuid = oi.product_uuid
         LEFT JOIN catalog.categories c ON c.category_uuid = p.category_uuid AND c.tenant_uuid = p.tenant_uuid AND c.business_uuid = p.business_uuid
         JOIN sales.orders o ON o.order_uuid = oi.order_uuid
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $4
           AND o.order_date BETWEEN $2::date AND $3::date
           AND o.status = 'completed'
         GROUP BY p.product_uuid, p.name, c.name
         ORDER BY revenue DESC
         LIMIT 10`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
    ]);

    const revenue = round2(Number(revenueRes.rows[0]?.revenue) || 0);
    const cogs = round2(Number(cogsRes.rows[0]?.cogs) || 0);
    const grossProfit = round2(revenue - cogs);
    const totalExpenses = round2(Number(expenseRes.rows[0]?.total_expenses) || 0);
    const netProfit = round2(grossProfit - totalExpenses);

    return {
      period: { start_date: startDate, end_date: endDate },
      revenue: {
        total: revenue,
        order_count: revenueRes.rows[0]?.order_count || 0,
        discount: Number(revenueRes.rows[0]?.total_discount) || 0,
        tax: Number(revenueRes.rows[0]?.total_tax) || 0,
      },
      cogs,
      gross_profit: grossProfit,
      gross_margin_pct: revenue > 0 ? Math.round((grossProfit / revenue) * 10000) / 100 : 0,
      expenses: { total: totalExpenses, count: expenseRes.rows[0]?.expense_count || 0 },
      net_profit: netProfit,
      net_margin_pct: revenue > 0 ? Math.round((netProfit / revenue) * 10000) / 100 : 0,
      top_products: topProductsRes.rows.map((r) => ({
        ...r,
        qty_sold: Number(r.qty_sold || 0),
        revenue: Number(r.revenue || 0),
        cogs: Number(r.cogs || 0),
      })),
    };
  }

  /**
   * Balance Sheet — assets, liabilities, equity from chart of accounts + general ledger (scoped by business_uuid).
   */
  static async getBalanceSheet(scope, { asOfDate } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID'); err.statusCode = 400; throw err;
    }
    const date = asOfDate || todayInDhaka();

    const result = await pool.query(
      `SELECT
         coa.account_uuid,
         coa.account_code,
         coa.account_name,
         coa.account_type,
         coa.account_category,
         coa.opening_balance,
         COALESCE(SUM(gl.debit_amount - gl.credit_amount), 0)::numeric AS movement
       FROM finance.chart_of_accounts coa
       LEFT JOIN finance.general_ledger gl
         ON gl.account_uuid = coa.account_uuid
         AND gl.tenant_uuid = coa.tenant_uuid
         AND gl.business_uuid = coa.business_uuid
         AND gl.transaction_date <= $2::date
       WHERE coa.tenant_uuid = $1 AND coa.business_uuid = $3 AND coa.is_active = true
       GROUP BY coa.account_uuid, coa.account_code, coa.account_name, coa.account_type, coa.account_category, coa.opening_balance
       ORDER BY coa.account_code`,
      [tenantUuid, date, businessUuid],
    );

    const accounts = result.rows.map((a) => {
      const opening = Number(a.opening_balance || 0);
      const mov = Number(a.movement || 0);
      const normalCredit = ['liability', 'equity', 'revenue'].includes(String(a.account_type || '').toLowerCase());
      const balance = round2(opening + (normalCredit ? -mov : mov));
      return { ...a, balance };
    });
    const group = (type) => accounts.filter((a) => a.account_type?.toLowerCase() === type);

    const assets = group('asset');
    const liabilities = group('liability');
    const equity = group('equity');

    const totalAssets = round2(assets.reduce((s, a) => s + a.balance, 0));
    const totalLiabilities = round2(liabilities.reduce((s, a) => s + a.balance, 0));
    const totalEquity = round2(equity.reduce((s, a) => s + a.balance, 0));

    return {
      as_of_date: date,
      assets: { accounts: assets, total: totalAssets },
      liabilities: { accounts: liabilities, total: totalLiabilities },
      equity: { accounts: equity, total: totalEquity },
      total_liabilities_and_equity: round2(totalLiabilities + totalEquity),
      balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01,
    };
  }

  /**
   * Sales report: summary, time_series (::text dates), by_product, by_category, by_payment_method.
   */
  static async getSalesReport(scope, { startDate, endDate, groupBy = 'day', limit = 50 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID'); err.statusCode = 400; throw err;
    }

    const dateGroupExpr = groupBy === 'month'
      ? `DATE_TRUNC('month', o.order_date)::date`
      : groupBy === 'week'
        ? `DATE_TRUNC('week', o.order_date)::date`
        : `o.order_date`;

    const [summaryRes, timeSeriesRes, byProductRes, byCategoryRes, byMethodRes] = await Promise.all([
      pool.query(
        `SELECT
           COALESCE(SUM(o.total_amount), 0)::numeric    AS revenue,
           COALESCE(SUM(o.discount_amount), 0)::numeric AS total_discount,
           COALESCE(SUM(o.tax_amount), 0)::numeric      AS total_tax,
           COUNT(*)::int                                AS order_count
         FROM sales.orders o
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $4
           AND o.order_date BETWEEN $2::date AND $3::date
           AND o.status = 'completed'`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT
           (${dateGroupExpr})::text AS period,
           COUNT(*)::int AS order_count,
           COALESCE(SUM(o.total_amount), 0)::numeric AS revenue
         FROM sales.orders o
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $5
           AND o.order_date BETWEEN $2::date AND $3::date
           AND o.status = 'completed'
         GROUP BY 1
         ORDER BY 1
         LIMIT $4`,
        [tenantUuid, startDate, endDate, Number(limit) || 50, businessUuid],
      ),
      pool.query(
        `SELECT
           p.product_uuid,
           p.name AS product_name,
           COALESCE(c.name, 'অন্যান্য') AS category_name,
           SUM(oi.quantity)::numeric AS qty_sold,
           COALESCE(SUM(oi.total), 0)::numeric AS revenue,
           COALESCE(SUM(COALESCE(p.cost_price, 0) * oi.quantity), 0)::numeric AS cost
         FROM sales.order_items oi
         JOIN catalog.products p ON p.product_uuid = oi.product_uuid
         LEFT JOIN catalog.categories c ON c.category_uuid = p.category_uuid AND c.tenant_uuid = p.tenant_uuid AND c.business_uuid = p.business_uuid
         JOIN sales.orders o ON o.order_uuid = oi.order_uuid
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $4
           AND o.order_date BETWEEN $2::date AND $3::date
           AND o.status = 'completed'
         GROUP BY p.product_uuid, p.name, c.name
         ORDER BY revenue DESC
         LIMIT 20`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT
           COALESCE(c.name, 'অন্যান্য') AS category,
           COALESCE(SUM(oi.total), 0)::numeric AS sales,
           COUNT(DISTINCT o.order_uuid)::int AS orders
         FROM sales.order_items oi
         JOIN catalog.products p ON p.product_uuid = oi.product_uuid
         LEFT JOIN catalog.categories c ON c.category_uuid = p.category_uuid AND c.tenant_uuid = p.tenant_uuid AND c.business_uuid = p.business_uuid
         JOIN sales.orders o ON o.order_uuid = oi.order_uuid
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $4
           AND o.order_date BETWEEN $2::date AND $3::date
           AND o.status = 'completed'
         GROUP BY COALESCE(c.name, 'অন্যান্য')
         ORDER BY sales DESC`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT
           COALESCE(NULLIF(o.payment_method, ''), 'cash') AS method,
           COALESCE(SUM(o.total_amount), 0)::numeric AS amount,
           COUNT(*)::int AS orders
         FROM sales.orders o
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $4
           AND o.order_date BETWEEN $2::date AND $3::date
           AND o.status = 'completed'
         GROUP BY COALESCE(NULLIF(o.payment_method, ''), 'cash')
         ORDER BY amount DESC`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
    ]);

    const totalSales = round2(Number(summaryRes.rows[0]?.revenue) || 0);
    const totalOrders = Number(summaryRes.rows[0]?.order_count) || 0;
    const avgOrder = totalOrders > 0 ? round2(totalSales / totalOrders) : 0;

    return {
      period: { start_date: startDate, end_date: endDate, group_by: groupBy },
      summary: {
        total_sales: totalSales,
        total_orders: totalOrders,
        average_order_value: avgOrder,
        total_discount: Number(summaryRes.rows[0]?.total_discount) || 0,
        total_tax: Number(summaryRes.rows[0]?.total_tax) || 0,
      },
      time_series: timeSeriesRes.rows.map((r) => ({
        period: String(r.period || ''),
        order_count: Number(r.order_count || 0),
        revenue: Number(r.revenue || 0),
      })),
      by_product: byProductRes.rows.map((r) => ({
        product_uuid: r.product_uuid,
        product_name: r.product_name,
        category_name: r.category_name,
        qty_sold: Number(r.qty_sold || 0),
        revenue: Number(r.revenue || 0),
        cost: Number(r.cost || 0),
      })),
      by_category: byCategoryRes.rows.map((r) => {
        const amt = Number(r.sales || 0);
        return {
          category: r.category,
          sales: amt,
          orders: Number(r.orders || 0),
          percentage: totalSales > 0 ? Math.round((amt / totalSales) * 1000) / 10 : 0,
        };
      }),
      by_payment_method: byMethodRes.rows.map((r) => {
        const amt = Number(r.amount || 0);
        return {
          method: r.method,
          amount: amt,
          orders: Number(r.orders || 0),
          percentage: totalSales > 0 ? Math.round((amt / totalSales) * 1000) / 10 : 0,
        };
      }),
    };
  }

  /**
   * Inventory valuation — current stock × cost price per product (scoped by business_uuid).
   */
  static async getInventoryValuation(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID'); err.statusCode = 400; throw err;
    }

    const result = await pool.query(
      `SELECT
         p.product_uuid,
         p.name AS product_name,
         p.sku,
         COALESCE(c.name, 'অন্যান্য') AS category_name,
         COALESCE(SUM(s.available_quantity), 0)::numeric AS stock_qty,
         COALESCE(p.alert_quantity, 0)::int AS alert_quantity,
         COALESCE(p.cost_price, 0)::numeric AS unit_cost,
         (COALESCE(SUM(s.available_quantity), 0) * COALESCE(p.cost_price, 0))::numeric AS total_value
       FROM catalog.products p
       LEFT JOIN catalog.categories c ON c.category_uuid = p.category_uuid AND c.tenant_uuid = p.tenant_uuid AND c.business_uuid = p.business_uuid
       LEFT JOIN inventory.stock s ON s.product_uuid = p.product_uuid AND s.tenant_uuid = p.tenant_uuid AND s.business_uuid = p.business_uuid AND s.variant_uuid IS NULL
       WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND p.is_active = true
       GROUP BY p.product_uuid, p.name, p.sku, c.name, p.alert_quantity, p.cost_price
       ORDER BY total_value DESC`,
      [tenantUuid, businessUuid],
    );

    let inStockCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    const catMap = new Map();
    const inStockRows = [];

    for (const r of result.rows) {
      const qty = Number(r.stock_qty || 0);
      const alert = Number(r.alert_quantity || 0);
      const val = Number(r.total_value || 0);
      if (qty <= 0) {
        outOfStockCount += 1;
      } else {
        if (qty <= alert) lowStockCount += 1;
        else inStockCount += 1;
        inStockRows.push({
          product_uuid: r.product_uuid,
          product_name: r.product_name,
          sku: r.sku,
          category_name: r.category_name,
          stock_qty: qty,
          unit_cost: Number(r.unit_cost || 0),
          total_value: val,
        });
      }
      const catKey = r.category_name || 'অন্যান্য';
      const entry = catMap.get(catKey) || { category: catKey, count: 0, total_value: 0 };
      entry.count += 1;
      entry.total_value = round2(entry.total_value + val);
      catMap.set(catKey, entry);
    }

    const totalValue = round2(inStockRows.reduce((s, r) => s + r.total_value, 0));
    return {
      products: inStockRows,
      by_category: [...catMap.values()].sort((a, b) => b.total_value - a.total_value),
      total_value: totalValue,
      product_count: inStockRows.length,
      in_stock_count: inStockCount,
      low_stock_count: lowStockCount,
      out_of_stock_count: outOfStockCount,
    };
  }

  /**
   * Dashboard charts payload (replaces hardcoded mock series on InventoryDashboard).
   */
  static async getDashboardCharts(scope, { days = 7 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID'); err.statusCode = 400; throw err;
    }

    const count = Math.min(Math.max(Number(days) || 7, 1), 90);
    const endDate = todayInDhaka();
    const startDate = addDays(endDate, -(count - 1));

    const [salesDailyRes, purchaseDailyRes, catRes, topStockRes, lowStockRes, stockSummaryRes] = await Promise.all([
      pool.query(
        `SELECT o.order_date::text AS date,
                COALESCE(SUM(o.total_amount), 0)::numeric AS sales,
                COUNT(*)::int AS orders
         FROM sales.orders o
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $4
           AND o.order_date BETWEEN $2::date AND $3::date
           AND o.status = 'completed'
         GROUP BY o.order_date
         ORDER BY o.order_date`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT po.purchase_date::text AS date,
                COALESCE(SUM(po.total_amount), 0)::numeric AS purchases
         FROM purchasing.purchase_orders po
         WHERE po.tenant_uuid = $1 AND po.business_uuid = $4
           AND po.purchase_date BETWEEN $2::date AND $3::date
           AND po.status::text <> 'cancelled'
         GROUP BY po.purchase_date
         ORDER BY po.purchase_date`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT COALESCE(c.name, 'অন্যান্য') AS name,
                COUNT(p.product_uuid)::int AS count
         FROM catalog.products p
         LEFT JOIN catalog.categories c ON c.category_uuid = p.category_uuid AND c.tenant_uuid = p.tenant_uuid AND c.business_uuid = p.business_uuid
         WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND p.is_active = true
         GROUP BY COALESCE(c.name, 'অন্যান্য')
         ORDER BY count DESC
         LIMIT 8`,
        [tenantUuid, businessUuid],
      ),
      pool.query(
        `SELECT p.name,
                COALESCE(SUM(s.available_quantity), 0)::numeric AS stock_qty,
                COALESCE(p.cost_price, 0)::numeric AS unit_cost,
                (COALESCE(SUM(s.available_quantity), 0) * COALESCE(p.cost_price, 0))::numeric AS value
         FROM catalog.products p
         LEFT JOIN inventory.stock s ON s.product_uuid = p.product_uuid AND s.tenant_uuid = p.tenant_uuid AND s.business_uuid = p.business_uuid AND s.variant_uuid IS NULL
         WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND p.is_active = true
         GROUP BY p.product_uuid, p.name, p.cost_price
         HAVING (COALESCE(SUM(s.available_quantity), 0) * COALESCE(p.cost_price, 0)) > 0
         ORDER BY value DESC
         LIMIT 5`,
        [tenantUuid, businessUuid],
      ),
      pool.query(
        `SELECT p.product_uuid,
                p.name,
                COALESCE(stock.qty, 0)::numeric AS available_quantity,
                COALESCE(p.alert_quantity, 0)::int AS alert_quantity
         FROM catalog.products p
         LEFT JOIN LATERAL (
           SELECT COALESCE(SUM(s.available_quantity), 0) AS qty
           FROM inventory.stock s
           WHERE s.tenant_uuid = p.tenant_uuid AND s.business_uuid = p.business_uuid
             AND s.product_uuid = p.product_uuid AND s.variant_uuid IS NULL
         ) stock ON true
         WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND p.is_active = true
           AND COALESCE(stock.qty, 0) <= COALESCE(p.alert_quantity, 0)
         ORDER BY COALESCE(stock.qty, 0) ASC
         LIMIT 5`,
        [tenantUuid, businessUuid],
      ),
      pool.query(
        `SELECT
           COUNT(*)::int AS total_products,
           COUNT(*) FILTER (WHERE qty > alert_qty)::int AS in_stock,
           COUNT(*) FILTER (WHERE qty > 0 AND qty <= alert_qty)::int AS low_stock,
           COUNT(*) FILTER (WHERE qty <= 0)::int AS out_of_stock
         FROM (
           SELECT p.product_uuid,
                  COALESCE(p.alert_quantity, 0) AS alert_qty,
                  COALESCE(SUM(s.available_quantity), 0) AS qty
           FROM catalog.products p
           LEFT JOIN inventory.stock s ON s.product_uuid = p.product_uuid AND s.tenant_uuid = p.tenant_uuid AND s.business_uuid = p.business_uuid AND s.variant_uuid IS NULL
           WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND p.is_active = true
           GROUP BY p.product_uuid, p.alert_quantity
         ) sub`,
        [tenantUuid, businessUuid],
      ),
    ]);

    const palette = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#82CA9D', '#4FACFE', '#F5576C'];
    const ss = stockSummaryRes.rows[0] || {};
    const totalProd = Number(ss.total_products || 0);
    const inStock = Number(ss.in_stock || 0);
    const lowStock = Number(ss.low_stock || 0);
    const outOfStock = Number(ss.out_of_stock || 0);
    const utilizationPct = totalProd > 0 ? Math.round(((inStock + lowStock) / totalProd) * 100) : 0;

    return {
      period: { start_date: startDate, end_date: endDate, days: count },
      sales_vs_purchases: fillDailySeries({
        endDate,
        days: count,
        salesRows: salesDailyRes.rows,
        purchaseRows: purchaseDailyRes.rows,
      }),
      categories: catRes.rows.map((r, idx) => ({
        name: r.name,
        count: Number(r.count || 0),
        color: palette[idx % palette.length],
      })),
      top_products: topStockRes.rows.map((r) => ({
        name: r.name,
        stock_qty: Number(r.stock_qty || 0),
        unit_cost: Number(r.unit_cost || 0),
        value: round2(Number(r.value || 0)),
      })),
      low_stock_products: lowStockRes.rows.map((r) => ({
        product_uuid: r.product_uuid,
        name: r.name,
        available_quantity: Number(r.available_quantity || 0),
        alert_quantity: Number(r.alert_quantity || 0),
      })),
      stock_summary: {
        total_products: totalProd,
        in_stock: inStock,
        low_stock: lowStock,
        out_of_stock: outOfStock,
        utilization_pct: utilizationPct,
      },
    };
  }

  /**
   * Cross-module Business Analysis for AnalysisPage (replaces hardcoded mock state).
   */
  static async getBusinessAnalysis(scope, { startDate, endDate }) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID'); err.statusCode = 400; throw err;
    }
    const prev = previousPeriodRange(startDate, endDate);

    const [
      currentPl,
      prevPl,
      salesTrendRes,
      expenseTrendRes,
      categoryPerfRes,
      expenseBreakRes,
      purchaseSummaryRes,
      topSuppliersRes,
      returnSummaryRes,
      customerSummaryRes,
      inventoryVal,
    ] = await Promise.all([
      this.getProfitAndLoss(scope, { startDate, endDate }),
      this.getProfitAndLoss(scope, { startDate: prev.startDate, endDate: prev.endDate }),
      pool.query(
        `SELECT o.order_date::text AS date,
                COALESCE(SUM(o.total_amount), 0)::numeric AS sales,
                COUNT(*)::int AS orders
         FROM sales.orders o
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $4
           AND o.order_date BETWEEN $2::date AND $3::date
           AND o.status = 'completed'
         GROUP BY o.order_date
         ORDER BY o.order_date`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT e.expense_date::text AS date,
                COALESCE(SUM(e.amount), 0)::numeric AS expenses
         FROM finance.expenses e
         WHERE e.tenant_uuid = $1 AND e.business_uuid = $4
           AND e.expense_date BETWEEN $2::date AND $3::date
         GROUP BY e.expense_date
         ORDER BY e.expense_date`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT
           COALESCE(c.name, 'অন্যান্য') AS category,
           COALESCE(SUM(oi.total), 0)::numeric AS revenue,
           COALESCE(SUM(COALESCE(p.cost_price, 0) * oi.quantity), 0)::numeric AS cost
         FROM sales.order_items oi
         JOIN catalog.products p ON p.product_uuid = oi.product_uuid
         LEFT JOIN catalog.categories c ON c.category_uuid = p.category_uuid AND c.tenant_uuid = p.tenant_uuid AND c.business_uuid = p.business_uuid
         JOIN sales.orders o ON o.order_uuid = oi.order_uuid
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $4
           AND o.order_date BETWEEN $2::date AND $3::date
           AND o.status = 'completed'
         GROUP BY COALESCE(c.name, 'অন্যান্য')
         ORDER BY revenue DESC`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT COALESCE(ec.name, 'সাধারণ খরচ') AS category,
                COALESCE(SUM(e.amount), 0)::numeric AS amount
         FROM finance.expenses e
         LEFT JOIN finance.expense_categories ec ON ec.category_uuid = e.category_uuid AND ec.tenant_uuid = e.tenant_uuid AND ec.business_uuid = e.business_uuid
         WHERE e.tenant_uuid = $1 AND e.business_uuid = $4
           AND e.expense_date BETWEEN $2::date AND $3::date
         GROUP BY COALESCE(ec.name, 'সাধারণ খরচ')
         ORDER BY amount DESC`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT COALESCE(SUM(total_amount), 0)::numeric AS total_purchases,
                COUNT(*)::int AS order_count,
                COUNT(DISTINCT supplier_uuid)::int AS supplier_count
         FROM purchasing.purchase_orders
         WHERE tenant_uuid = $1 AND business_uuid = $4
           AND purchase_date BETWEEN $2::date AND $3::date
           AND status::text <> 'cancelled'`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT s.supplier_uuid, s.name,
                COALESCE(SUM(po.total_amount), 0)::numeric AS purchases,
                COUNT(*)::int AS orders
         FROM purchasing.purchase_orders po
         JOIN purchasing.suppliers s ON s.supplier_uuid = po.supplier_uuid AND s.tenant_uuid = po.tenant_uuid AND s.business_uuid = po.business_uuid
         WHERE po.tenant_uuid = $1 AND po.business_uuid = $4
           AND po.purchase_date BETWEEN $2::date AND $3::date
           AND po.status::text <> 'cancelled'
         GROUP BY s.supplier_uuid, s.name
         ORDER BY purchases DESC
         LIMIT 5`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT COUNT(*)::int AS total_returns,
                COALESCE(SUM(total_amount), 0)::numeric AS return_value
         FROM sales.returns
         WHERE tenant_uuid = $1 AND business_uuid = $4
           AND return_date BETWEEN $2::date AND $3::date
           AND status <> 'rejected'`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      pool.query(
        `SELECT COUNT(*)::int AS total_customers,
                COUNT(*) FILTER (WHERE created_at::date BETWEEN $2::date AND $3::date)::int AS new_customers
         FROM sales.tenant_customers
         WHERE tenant_uuid = $1 AND business_uuid = $4`,
        [tenantUuid, startDate, endDate, businessUuid],
      ),
      this.getInventoryValuation(scope),
    ]);

    const expByDate = new Map(expenseTrendRes.rows.map((r) => [String(r.date).slice(0, 10), Number(r.expenses || 0)]));
    const salesByDate = new Map(salesTrendRes.rows.map((r) => [String(r.date).slice(0, 10), {
      sales: Number(r.sales || 0),
      orders: Number(r.orders || 0),
    }]));
    const allDates = [...new Set([...salesByDate.keys(), ...expByDate.keys()])].sort();
    const trend = allDates.map((date) => {
      const s = salesByDate.get(date) || { sales: 0, orders: 0 };
      const exp = round2(expByDate.get(date) || 0);
      return { date, sales: round2(s.sales), expenses: exp, profit: round2(s.sales - exp), orders: s.orders };
    });

    const rev = currentPl.revenue.total;
    const totalOutflow = round2(currentPl.cogs + currentPl.expenses.total);
    const totalExpOnly = currentPl.expenses.total;
    const purchTotal = round2(Number(purchaseSummaryRes.rows[0]?.total_purchases || 0));
    const purchCount = Number(purchaseSummaryRes.rows[0]?.order_count || 0);
    const retCount = Number(returnSummaryRes.rows[0]?.total_returns || 0);
    const retVal = round2(Number(returnSummaryRes.rows[0]?.return_value || 0));
    const ordCount = currentPl.revenue.order_count || 0;

    return {
      period: { start_date: startDate, end_date: endDate },
      previous_period: { start_date: prev.startDate, end_date: prev.endDate },
      metrics: {
        total_revenue: rev,
        total_cogs: currentPl.cogs,
        gross_profit: currentPl.gross_profit,
        total_expenses: currentPl.expenses.total,
        total_cost_and_expenses: totalOutflow,
        net_profit: currentPl.net_profit,
        profit_margin_pct: currentPl.net_margin_pct,
        order_count: ordCount,
        average_order_value: ordCount > 0 ? round2(rev / ordCount) : 0,
        revenue_growth_pct: growthPct(rev, prevPl.revenue.total),
        expense_growth_pct: growthPct(currentPl.expenses.total, prevPl.expenses.total),
        profit_growth_pct: growthPct(currentPl.net_profit, prevPl.net_profit),
      },
      trend,
      top_products: (currentPl.top_products || []).map((p) => {
        const profit = round2(p.revenue - p.cogs);
        return {
          product_uuid: p.product_uuid,
          name: p.product_name,
          category_name: p.category_name,
          units: p.qty_sold,
          revenue: round2(p.revenue),
          cost: round2(p.cogs),
          profit,
          margin_pct: p.revenue > 0 ? Math.round((profit / p.revenue) * 1000) / 10 : 0,
        };
      }),
      category_performance: categoryPerfRes.rows.map((c) => {
        const rAmt = round2(Number(c.revenue || 0));
        const cAmt = round2(Number(c.cost || 0));
        const profit = round2(rAmt - cAmt);
        return {
          category: c.category,
          revenue: rAmt,
          cost: cAmt,
          profit,
          margin_pct: rAmt > 0 ? Math.round((profit / rAmt) * 1000) / 10 : 0,
        };
      }),
      expense_breakdown: expenseBreakRes.rows.map((e) => {
        const amt = round2(Number(e.amount || 0));
        return {
          category: e.category,
          amount: amt,
          percentage: totalExpOnly > 0 ? Math.round((amt / totalExpOnly) * 1000) / 10 : 0,
        };
      }),
      purchase_summary: {
        total_purchases: purchTotal,
        order_count: purchCount,
        supplier_count: Number(purchaseSummaryRes.rows[0]?.supplier_count || 0),
        average_order_value: purchCount > 0 ? round2(purchTotal / purchCount) : 0,
        top_suppliers: topSuppliersRes.rows.map((s) => ({
          supplier_uuid: s.supplier_uuid,
          name: s.name,
          purchases: round2(Number(s.purchases || 0)),
          orders: Number(s.orders || 0),
        })),
      },
      return_summary: {
        total_returns: retCount,
        return_value: retVal,
        return_rate_pct: rev > 0 ? Math.round((retVal / rev) * 1000) / 10 : 0,
      },
      customer_summary: {
        total_customers: Number(customerSummaryRes.rows[0]?.total_customers || 0),
        new_customers: Number(customerSummaryRes.rows[0]?.new_customers || 0),
      },
      inventory_summary: {
        total_value: inventoryVal.total_value,
        product_count: inventoryVal.product_count,
        in_stock_count: inventoryVal.in_stock_count,
        low_stock_count: inventoryVal.low_stock_count,
        out_of_stock_count: inventoryVal.out_of_stock_count,
      },
    };
  }

  /**
   * Product & category profitability (revenue, COGS, gross profit, margin %).
   */
  static async getProfitabilityReport(scope, { startDate, endDate } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await pool.query(
      `SELECT p.product_uuid, p.name AS product_name, COALESCE(c.name, 'অন্যান্য') AS category_name,
              COALESCE(SUM(oi.quantity), 0)::numeric AS qty_sold,
              COALESCE(SUM(oi.total), 0)::numeric AS revenue,
              COALESCE(SUM(oi.quantity * COALESCE(p.cost_price, 0)), 0)::numeric AS cogs
       FROM sales.order_items oi
       JOIN sales.orders o ON o.order_uuid = oi.order_uuid
       JOIN catalog.products p ON p.product_uuid = oi.product_uuid
       LEFT JOIN catalog.categories c ON c.category_uuid = p.category_uuid
       WHERE o.tenant_uuid = $1 AND o.business_uuid = $2
         AND o.status::text <> 'cancelled'
         AND ${isSaleSql('o')}
         AND o.order_date BETWEEN $3::date AND $4::date
       GROUP BY p.product_uuid, p.name, c.name
       ORDER BY revenue DESC`,
      [tenantUuid, businessUuid, startDate, endDate],
    );

    const byProduct = res.rows.map((r) => {
      const revenue = round2(Number(r.revenue || 0));
      const cogs = round2(Number(r.cogs || 0));
      const grossProfit = round2(revenue - cogs);
      return {
        product_uuid: r.product_uuid,
        product_name: r.product_name,
        category_name: r.category_name,
        qty_sold: Number(r.qty_sold || 0),
        revenue,
        cogs,
        gross_profit: grossProfit,
        margin_pct: revenue > 0 ? Math.round((grossProfit / revenue) * 1000) / 10 : 0,
      };
    });

    const totalRev = round2(byProduct.reduce((s, r) => s + r.revenue, 0));
    const totalCogs = round2(byProduct.reduce((s, r) => s + r.cogs, 0));
    const totalProfit = round2(totalRev - totalCogs);

    return {
      period: { start_date: startDate, end_date: endDate },
      summary: {
        revenue: totalRev,
        cogs: totalCogs,
        gross_profit: totalProfit,
        margin_pct: totalRev > 0 ? Math.round((totalProfit / totalRev) * 1000) / 10 : 0,
      },
      by_product: byProduct,
    };
  }

  /**
   * Branch-wise sales & order comparison for the active business.
   */
  static async getBranchComparison(scope, { startDate, endDate } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await pool.query(
      `SELECT br.branch_uuid, br.name AS branch_name, br.code AS branch_code, br.is_main,
              COUNT(o.order_uuid)::int AS order_count,
              COALESCE(SUM(o.total_amount), 0)::numeric AS sales_total,
              COALESCE(SUM(o.paid_amount), 0)::numeric AS collected_total
       FROM business.branches br
       LEFT JOIN inventory.warehouses w ON w.branch_uuid = br.branch_uuid AND w.business_uuid = br.business_uuid
       LEFT JOIN sales.orders o ON o.warehouse_uuid = w.warehouse_uuid
         AND o.tenant_uuid = br.tenant_uuid AND o.business_uuid = br.business_uuid
         AND o.status::text <> 'cancelled'
         AND ${isSaleSql('o')}
         AND o.order_date BETWEEN $3::date AND $4::date
       WHERE br.tenant_uuid = $1 AND br.business_uuid = $2 AND br.is_active = true
       GROUP BY br.branch_uuid, br.name, br.code, br.is_main
       ORDER BY br.is_main DESC, sales_total DESC`,
      [tenantUuid, businessUuid, startDate, endDate],
    );

    return {
      period: { start_date: startDate, end_date: endDate },
      branches: res.rows.map((r) => ({
        branch_uuid: r.branch_uuid,
        branch_name: r.branch_name,
        branch_code: r.branch_code,
        is_main: Boolean(r.is_main),
        order_count: Number(r.order_count || 0),
        sales_total: round2(Number(r.sales_total || 0)),
        collected_total: round2(Number(r.collected_total || 0)),
      })),
    };
  }

  /**
   * Cross-module global search (products, customers, suppliers, orders) scoped to the active business.
   */
  static async globalSearch(scope, rawQuery = '') {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const q = String(rawQuery || '').trim();
    if (!q) return { query: '', products: [], customers: [], suppliers: [], orders: [] };
    // % and _ typed by the user are ordinary characters, not wildcards.
    const like = `%${q.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`;

    const [productsRes, customersRes, suppliersRes, ordersRes] = await Promise.all([
      pool.query(
        `SELECT product_uuid, name, sku, barcode, selling_price
         FROM catalog.products
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true
           AND (LOWER(name) LIKE $3 OR LOWER(COALESCE(sku, '')) LIKE $3 OR LOWER(COALESCE(barcode, '')) LIKE $3)
         ORDER BY name LIMIT 10`,
        [tenantUuid, businessUuid, like],
      ),
      pool.query(
        `SELECT tc.user_uuid AS customer_uuid,
                NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS name,
                uc.phone
         FROM sales.tenant_customers tc
         JOIN core.user_cache uc ON uc.user_uuid = tc.user_uuid
         WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2
           AND (LOWER(COALESCE(concat_ws(' ', uc.first_name, uc.last_name), '')) LIKE $3 OR LOWER(COALESCE(uc.phone, '')) LIKE $3)
         ORDER BY uc.first_name LIMIT 10`,
        [tenantUuid, businessUuid, like],
      ),
      pool.query(
        `SELECT supplier_uuid, name, phone, email
         FROM purchasing.suppliers
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true
           AND (LOWER(name) LIKE $3 OR LOWER(COALESCE(phone, '')) LIKE $3)
         ORDER BY name LIMIT 10`,
        [tenantUuid, businessUuid, like],
      ),
      pool.query(
        `SELECT order_uuid, order_number, order_date::text AS order_date, total_amount, status::text AS status,
                COALESCE(sale_type, 'pos') AS sale_type
         FROM sales.orders
         WHERE tenant_uuid = $1 AND business_uuid = $2
           AND LOWER(order_number) LIKE $3
         ORDER BY created_at DESC LIMIT 10`,
        [tenantUuid, businessUuid, like],
      ),
    ]);

    return {
      query: q,
      products: productsRes.rows,
      customers: customersRes.rows,
      suppliers: suppliersRes.rows,
      orders: ordersRes.rows,
    };
  }
}

module.exports = ReportModel;

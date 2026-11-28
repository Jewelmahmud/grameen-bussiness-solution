const SafeQuery = require('../utils/safeQuery');
const Bookkeeper = require('../finance/bookkeeper');
const CashBookModel = require('./CashBookModel');
const CustomerDuesModel = require('./CustomerDuesModel');
const LedgerReportModel = require('./LedgerReportModel');
const { planRange } = require('../finance/ledgerReports');
const { round2 } = require('../purchasing/purchaseRules');
const { todayInDhaka } = require('../warranty/warrantyRules');

const num = (v) => Number(v || 0);

/**
 * The owner's combined, read-only view of every active business of the tenant for a date range.
 * Each figure is read for one business at a time through the same code as that business's own screens,
 * so the combined view can never disagree with them; the totals are plain sums.
 * net_profit comes from the business's books and is null where accounting is off.
 */
class OwnerSummaryModel {
  async summary(tenantUuid, range = {}) {
    const { start, end } = planRange(range, todayInDhaka());
    const list = await SafeQuery.execute(
      `SELECT business_uuid, COALESCE(NULLIF(business_name_en, ''), business_name) AS name
       FROM business.businesses
       WHERE tenant_uuid = $1 AND is_active = true
       ORDER BY is_primary DESC, created_at ASC`,
      [tenantUuid],
    );
    const empty = { sales_total: 0, cash_in: 0, cash_out: 0, total_due: 0, net_profit: null };
    if (!list.rows.length) return { businesses: [], totals: empty };

    const accountingOn = await Bookkeeper.enabled({ query: (sql, params) => SafeQuery.execute(sql, params) }, tenantUuid);

    const businesses = [];
    for (const b of list.rows) {
      const scope = { tenantUuid, businessUuid: b.business_uuid };
      // eslint-disable-next-line no-await-in-loop
      const [sales, cash, due, books] = await Promise.all([
        SafeQuery.execute(
          `SELECT COALESCE(SUM(total_amount), 0) AS sales_total FROM sales.orders
           WHERE tenant_uuid = $1 AND business_uuid = $2 AND status = 'completed' AND order_date BETWEEN $3::date AND $4::date`,
          [tenantUuid, b.business_uuid, start, end],
        ),
        CashBookModel.load(scope, { start, end }),
        SafeQuery.execute(
          `SELECT COALESCE(SUM(x.due), 0) AS total_due
           FROM (SELECT ${CustomerDuesModel.dueExpression('tc')} AS due
                 FROM sales.tenant_customers tc
                 WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2) x
           WHERE x.due > 0`,
          [tenantUuid, b.business_uuid],
        ),
        accountingOn ? LedgerReportModel.profitAndLoss(scope, { start, end }) : Promise.resolve(null),
      ]);
      businesses.push({
        business_uuid: b.business_uuid,
        name: b.name,
        sales_total: round2(num(sales.rows[0] && sales.rows[0].sales_total)),
        cash_in: round2(num(cash.totals.in)),
        cash_out: round2(num(cash.totals.out)),
        total_due: round2(num(due.rows[0] && due.rows[0].total_due)),
        net_profit: books ? round2(num(books.net_profit)) : null,
      });
    }

    const sum = (key) => round2(businesses.reduce((s, b) => s + b[key], 0));
    const profits = businesses.filter((b) => b.net_profit !== null);
    return {
      businesses,
      totals: {
        sales_total: sum('sales_total'),
        cash_in: sum('cash_in'),
        cash_out: sum('cash_out'),
        total_due: sum('total_due'),
        net_profit: profits.length ? round2(profits.reduce((s, b) => s + b.net_profit, 0)) : null,
      },
    };
  }
}

module.exports = new OwnerSummaryModel();

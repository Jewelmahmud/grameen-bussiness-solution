const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const Bookkeeper = require('../finance/bookkeeper');
const { ACCOUNT } = require('../finance/defaultChart');
const { round2 } = require('../purchasing/purchaseRules');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { assertScope } = require('../utils/businessScope');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** Customers with an earlier due that has no journal entry yet. */
const unpostedSql = (extra = '') => `SELECT tc.user_uuid AS customer_uuid,
         NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS name, uc.phone, tc.opening_due
  FROM sales.tenant_customers tc
  LEFT JOIN core.user_cache uc ON uc.user_uuid = tc.user_uuid
  WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2 AND tc.opening_due > 0 ${extra}
    AND NOT EXISTS (SELECT 1 FROM finance.journal_entries je
                    WHERE je.tenant_uuid = tc.tenant_uuid AND je.business_uuid = tc.business_uuid
                      AND je.reference_type = 'customer_opening_due' AND je.reference_uuid = tc.user_uuid)
  ORDER BY tc.opening_due DESC`;

/**
 * A customer's earlier due (from before the shop kept dues here) in the books: Dr receivable /
 * Cr owner's equity. New customers are posted as they are added; older ones only when the owner asks.
 */
class OpeningDueModel {
  async status(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const reader = { query: (sql, params) => SafeQuery.execute(sql, params) };
    if (!(await Bookkeeper.enabled(reader, tenantUuid))) {
      return { accounting_enabled: false, customers: [], total_unposted: 0, receivable_opening_balance: 0 };
    }
    const params = [tenantUuid, businessUuid];
    const unposted = await SafeQuery.execute(unpostedSql(), params);
    const receivable = await SafeQuery.execute(
      `SELECT opening_balance FROM finance.chart_of_accounts
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND account_code = $3`,
      [...params, ACCOUNT.RECEIVABLE],
    );
    const customers = unposted.rows.map((r) => ({ ...r, opening_due: Number(r.opening_due) }));
    return {
      accounting_enabled: true,
      customers,
      total_unposted: round2(customers.reduce((s, c) => s + c.opening_due, 0)),
      // already typed on account 1100: posting the same dues again would count them twice
      receivable_opening_balance: Number(receivable.rows[0]?.opening_balance || 0),
    };
  }

  /** Post the earlier dues of the chosen customers (all unposted ones when none are named). */
  async post(scope, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const ids = Array.isArray(body.customer_uuids) ? body.customer_uuids.map(String) : null;
    if (ids && ids.some((id) => !SecurityUtils.isValidUUID(id))) throw fail(400, 'গ্রাহক অবৈধ (customer_uuids)');

    return SafeQuery.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`opening_due:${tenantUuid}:${businessUuid}`]);
      if (!(await Bookkeeper.enabled(client, tenantUuid))) throw fail(400, 'আপনার প্ল্যানে হিসাবরক্ষণ নেই');
      const params = ids ? [tenantUuid, businessUuid, ids] : [tenantUuid, businessUuid];
      const rows = (await client.query(unpostedSql(ids ? 'AND tc.user_uuid = ANY($3::uuid[])' : ''), params)).rows;
      const date = todayInDhaka();
      let total = 0;
      for (const row of rows) {
        // eslint-disable-next-line no-await-in-loop
        await Bookkeeper.recordCustomerOpeningDue(client, scope, {
          customerUuid: row.customer_uuid, name: row.name, amount: Number(row.opening_due), date, userId,
        });
        total = round2(total + Number(row.opening_due));
      }
      return { posted: rows.length, total };
    });
  }
}

module.exports = new OpeningDueModel();

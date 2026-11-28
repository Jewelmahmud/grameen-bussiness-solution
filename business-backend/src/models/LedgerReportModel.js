const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { isRealDate } = require('../finance/expenseRules');
const { todayInDhaka } = require('../warranty/warrantyRules');
const {
  trialBalance, profitAndLoss, balanceSheet, accountStatement, cashFlowStatement, planRange,
} = require('../finance/ledgerReports');

const { assertScope } = require('../utils/businessScope');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** The day after a YYYY-MM-DD date (UTC arithmetic, so no time-zone shift). */
const nextDay = (date) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/**
 * Accounting reports read from posted ledger rows (finance.general_ledger) plus each
 * account's entered opening balance. Nothing is stored, so the reports cannot drift
 * from the books.
 */
class LedgerReportModel {
  /**
   * Every account of the tenant with its ledger movement split at `start`:
   * before_* = movement before start, debit/credit = movement from start to end.
   */
  async _accounts(scope, start, end) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const result = await SafeQuery.execute(
      `SELECT a.account_uuid, a.account_code, a.account_name, a.account_name_bn,
              a.account_type, a.account_category, a.opening_balance,
              COALESCE(SUM(gl.debit_amount)  FILTER (WHERE gl.transaction_date <  $2::date), 0) AS before_debit,
              COALESCE(SUM(gl.credit_amount) FILTER (WHERE gl.transaction_date <  $2::date), 0) AS before_credit,
              COALESCE(SUM(gl.debit_amount)  FILTER (WHERE gl.transaction_date >= $2::date), 0) AS debit,
              COALESCE(SUM(gl.credit_amount) FILTER (WHERE gl.transaction_date >= $2::date), 0) AS credit
       FROM finance.chart_of_accounts a
       LEFT JOIN finance.general_ledger gl
              ON gl.account_uuid = a.account_uuid
             AND gl.tenant_uuid = a.tenant_uuid
             AND gl.business_uuid = a.business_uuid
             AND gl.transaction_date <= $3::date
       WHERE a.tenant_uuid = $1 AND a.business_uuid = $4
       GROUP BY a.account_uuid, a.account_code, a.account_name, a.account_name_bn,
                a.account_type, a.account_category, a.opening_balance
       ORDER BY a.account_code`,
      [tenantUuid, start, end, businessUuid],
    );
    return result.rows;
  }

  async trialBalance(scope, range = {}) {
    const { start, end } = planRange(range, todayInDhaka());
    const tb = trialBalance(await this._accounts(scope, start, end));
    return { start, end, ...tb };
  }

  async profitAndLoss(scope, range = {}) {
    const { start, end } = planRange(range, todayInDhaka());
    const pl = profitAndLoss(await this._accounts(scope, start, end));
    return { period: { start_date: start, end_date: end }, ...pl };
  }

  async balanceSheet(scope, { asOf } = {}) {
    const date = asOf || todayInDhaka();
    if (!isRealDate(date)) throw fail(400, 'তারিখ অবৈধ (as_of_date)');
    // Movement before the next day = everything up to and including the date.
    const bs = balanceSheet(await this._accounts(scope, nextDay(date), date));
    return { as_of_date: date, ...bs };
  }

  async accountStatement(scope, accountUuid, range = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(accountUuid)) throw fail(400, 'অ্যাকাউন্ট আইডি অবৈধ');
    const { start, end } = planRange(range, todayInDhaka());

    const acc = await SafeQuery.execute(
      `SELECT a.account_uuid, a.account_code, a.account_name, a.account_name_bn,
              a.account_type, a.account_category, a.opening_balance,
              COALESCE(SUM(gl.debit_amount), 0)  AS before_debit,
              COALESCE(SUM(gl.credit_amount), 0) AS before_credit
       FROM finance.chart_of_accounts a
       LEFT JOIN finance.general_ledger gl
              ON gl.account_uuid = a.account_uuid
             AND gl.tenant_uuid = a.tenant_uuid
             AND gl.business_uuid = a.business_uuid
             AND gl.transaction_date < $3::date
       WHERE a.tenant_uuid = $1 AND a.business_uuid = $4 AND a.account_uuid = $2
       GROUP BY a.account_uuid, a.account_code, a.account_name, a.account_name_bn,
                a.account_type, a.account_category, a.opening_balance`,
      [tenantUuid, accountUuid, start, businessUuid],
    );
    const account = acc.rows[0];
    if (!account) throw fail(404, 'অ্যাকাউন্ট পাওয়া যায়নি');

    const lines = await SafeQuery.execute(
      `SELECT gl.transaction_date::text AS date, je.entry_number, je.entry_uuid,
              COALESCE(NULLIF(gl.description, ''), je.description, '') AS description,
              gl.reference_type, gl.reference_uuid,
              gl.debit_amount AS debit, gl.credit_amount AS credit, gl.created_at
       FROM finance.general_ledger gl
       LEFT JOIN finance.journal_entries je ON je.entry_uuid = gl.entry_uuid AND je.tenant_uuid = gl.tenant_uuid
       WHERE gl.tenant_uuid = $1 AND gl.business_uuid = $5 AND gl.account_uuid = $2
         AND gl.transaction_date BETWEEN $3::date AND $4::date
       ORDER BY gl.transaction_date, gl.created_at, gl.id`,
      [tenantUuid, accountUuid, start, end, businessUuid],
    );

    return { start, end, ...accountStatement(account, account, lines.rows) };
  }

  async cashFlow(scope, range = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const { start, end } = planRange(range, todayInDhaka());
    const [accounts, lines] = await Promise.all([
      this._accounts(scope, start, end),
      SafeQuery.execute(
        `SELECT gl.transaction_date::text AS date,
                gl.account_uuid, a.account_code, a.account_name, a.account_name_bn,
                gl.entry_uuid, je.entry_number,
                COALESCE(NULLIF(je.reference_type, ''), gl.reference_type, 'manual') AS reference_type,
                COALESCE(NULLIF(gl.description, ''), je.description, '') AS description,
                gl.debit_amount AS debit, gl.credit_amount AS credit,
                ARRAY(
                  SELECT DISTINCT ca.account_type || ':' || COALESCE(ca.account_category, '') || ':' || ca.account_code
                  FROM finance.journal_entry_lines jl
                  JOIN finance.chart_of_accounts ca
                    ON ca.account_uuid = jl.account_uuid
                   AND ca.tenant_uuid = $1
                   AND ca.business_uuid = $4
                  WHERE jl.entry_uuid = gl.entry_uuid AND jl.account_uuid <> gl.account_uuid
                ) AS counterparts
         FROM finance.general_ledger gl
         JOIN finance.chart_of_accounts a
           ON a.account_uuid = gl.account_uuid
          AND a.tenant_uuid = gl.tenant_uuid
          AND a.business_uuid = gl.business_uuid
         LEFT JOIN finance.journal_entries je
           ON je.entry_uuid = gl.entry_uuid
          AND je.tenant_uuid = gl.tenant_uuid
          AND je.business_uuid = gl.business_uuid
         WHERE gl.tenant_uuid = $1 AND gl.business_uuid = $4
           AND a.account_type = 'asset' AND a.account_code ~ '^10[0-9]{2}$'
           AND gl.transaction_date BETWEEN $2::date AND $3::date
         ORDER BY gl.transaction_date, gl.created_at, gl.id`,
        [tenantUuid, start, end, businessUuid],
      ),
    ]);
    return { period: { start_date: start, end_date: end }, ...cashFlowStatement(accounts, lines.rows) };
  }
}

module.exports = new LedgerReportModel();

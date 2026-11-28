/**
 * Writing posted lines into the general ledger and the account balances.
 * Shared by manual posting (AccountingModel.postJournalEntry) and automatic bookkeeping
 * (finance/bookkeeper.js), so both move balances the same way. Runs on the caller's transaction client.
 */
const { round2 } = require('../purchasing/purchaseRules');
const { assertScope } = require('../utils/businessScope');

/**
 * @param {object} client pg client inside a transaction
 * @param {{scope:{tenantUuid:string,businessUuid:string}, entryUuid:string, date:string, lines:Array}} args
 *        lines: rows with account_uuid, debit_amount, credit_amount, description, account_type;
 *        already ordered by account_uuid so concurrent postings lock accounts in the same order
 */
async function applyLinesToLedger(client, { scope, entryUuid, date, lines }) {
  const { tenantUuid, businessUuid } = assertScope(scope);
  for (const line of lines) {
    const balRes = await client.query(
      `SELECT COALESCE(current_balance, 0) AS balance
       FROM finance.chart_of_accounts WHERE tenant_uuid = $2 AND business_uuid = $3 AND account_uuid = $1 FOR UPDATE`,
      [line.account_uuid, tenantUuid, businessUuid],
    );
    const currentBalance = Number(balRes.rows[0]?.balance || 0);

    // asset/expense: debit increases; liability/equity/revenue: credit increases
    const normalDebit = ['asset', 'expense'].includes(line.account_type);
    const delta = normalDebit
      ? Number(line.debit_amount) - Number(line.credit_amount)
      : Number(line.credit_amount) - Number(line.debit_amount);
    const newBalance = round2(currentBalance + delta);

    await client.query(
      `INSERT INTO finance.general_ledger
         (tenant_uuid, business_uuid, account_uuid, transaction_date, entry_uuid,
          debit_amount, credit_amount, running_balance, description)
       VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9)`,
      [tenantUuid, businessUuid, line.account_uuid, date, entryUuid,
        Number(line.debit_amount), Number(line.credit_amount), newBalance, line.description],
    );
    await client.query(
      `UPDATE finance.chart_of_accounts
       SET current_balance = $1, updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $3 AND business_uuid = $4 AND account_uuid = $2`,
      [newBalance, line.account_uuid, tenantUuid, businessUuid],
    );
  }
}

module.exports = { applyLinesToLedger };

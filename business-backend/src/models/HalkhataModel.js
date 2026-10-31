const pool = require('../config/database');
const SecurityUtils = require('../utils/security');

/**
 * HalkhataModel - customer dues for Halkhata (digital baki ledger)
 *
 * Balances come from accounting (finance.api_halkhata_customer_balances view)
 * which sums debit - credit on each customer's accounts receivable account.
 * Payment recording follows the same single-source-of-truth: a journal entry
 * (credit to the customer's AR account, debit to the cash account) reduces
 * the due balance.
 */
class HalkhataModel {
  /** Generate an HM-YYMMDD-##### journal/payment number */
  static _generateNumber(prefix) {
    const now = new Date();
    const stamp = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const rand = Math.floor(10000 + Math.random() * 89999);
    return `${prefix}-${stamp}-${rand}`;
  }

  /**
   * Customers with outstanding dues for a tenant.
   * @returns rows: { id, customer_name, customer_phone, due, last_payment_at }
   */
  static async listCustomersWithDue(tenantUuid, { minDue = 0.01, limit = 200 } = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }

    const result = await pool.query(
      `SELECT
        h.user_uuid AS id,
        h.customer_name AS name,
        h.customer_phone AS phone,
        h.customer_code,
        h.account_receivable_uuid,
        h.current_balance::numeric AS due,
        (SELECT MAX(gl.transaction_date)
           FROM finance.general_ledger gl
          WHERE gl.tenant_uuid = h.tenant_uuid
            AND gl.account_uuid = h.account_receivable_uuid
            AND gl.credit_amount > 0) AS last_payment_at
       FROM finance.api_halkhata_customer_balances h
       WHERE h.tenant_uuid = $1 AND h.current_balance >= $2
       ORDER BY h.current_balance DESC
       LIMIT $3`,
      [tenantUuid, Number(minDue) || 0.01, Number(limit) || 200],
    );

    return result.rows.map((row) => ({
      ...row,
      due: Number(row.due) || 0,
    }));
  }

  /**
   * Get one customer's due balance.
   */
  static async getCustomerDue(tenantUuid, customerUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(customerUuid)) {
      const err = new Error('Invalid UUID');
      err.statusCode = 400;
      throw err;
    }
    const result = await pool.query(
      `SELECT
        h.user_uuid AS id,
        h.customer_name AS name,
        h.customer_phone AS phone,
        h.current_balance::numeric AS due
       FROM finance.api_halkhata_customer_balances h
       WHERE h.tenant_uuid = $1 AND h.user_uuid = $2
       LIMIT 1`,
      [tenantUuid, customerUuid],
    );
    const row = result.rows[0];
    if (!row) return null;
    return { ...row, due: Number(row.due) || 0 };
  }

  /**
   * Record a halkhata payment (customer pays part/all of their due).
   * Creates a posted journal entry: credit to customer AR account,
   * debit to the tenant's asset (cash) account when one exists, and
   * matching general_ledger rows.
   *
   * @param {Object} params
   * @param {string} params.tenantUuid
   * @param {string} params.customerUuid - sales/customers user_uuid
   * @param {number} params.amount
   * @param {string|null} [params.userId] - auth user collecting payment
   * @param {string} [params.notes]
   * @returns {Object} payment summary with new_balance
   */
  static async recordPayment({ tenantUuid, customerUuid, amount, userId = null, notes = null }) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(customerUuid)) {
      const err = new Error('Invalid UUID');
      err.statusCode = 400;
      throw err;
    }
    const paymentAmount = Number(amount);
    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      const err = new Error('পরিমাণ (amount) অবৈধ - ইতিবাচক সংখ্যা প্রয়োজন');
      err.statusCode = 400;
      throw err;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Customer's AR account (created with customer mapping)
      const mappingRes = await client.query(
        `SELECT account_receivable_uuid
         FROM finance.customer_account_mapping
         WHERE tenant_uuid = $1 AND user_uuid = $2 AND is_active = true
         LIMIT 1`,
        [tenantUuid, customerUuid],
      );
      const arAccount = mappingRes.rows[0]?.account_receivable_uuid;
      if (!arAccount) {
        const err = new Error('গ্রাহকের প্রাপ্তযোগ্য হিসাব (AR account) পাওয়া যায়নি');
        err.statusCode = 404;
        throw err;
      }

      // Current due (from ledger)
      const balanceRes = await client.query(
        `SELECT COALESCE(SUM(debit_amount - credit_amount), 0)::numeric AS balance
         FROM finance.general_ledger
         WHERE tenant_uuid = $1 AND account_uuid = $2`,
        [tenantUuid, arAccount],
      );
      const currentDue = Number(balanceRes.rows[0]?.balance) || 0;
      if (paymentAmount > currentDue + 0.001 && currentDue >= 0) {
        await client.query('ROLLBACK');
        const err = new Error(
          `প্রদানের পরিমাণ (৳${paymentAmount.toFixed(2)}) বকেয়ার (৳${currentDue.toFixed(2)}) চেয়ে বেশি হতে পারে না`,
        );
        err.statusCode = 400;
        throw err;
      }

      // Cash/asset account for the double-entry debit side
      const cashRes = await client.query(
        `SELECT account_uuid
         FROM finance.chart_of_accounts
         WHERE tenant_uuid = $1 AND is_active = true
           AND (account_type = 'asset' OR account_type = 'Asset')
           AND account_uuid <> $2
         ORDER BY account_code ASC
         LIMIT 1`,
        [tenantUuid, arAccount],
      );
      const cashAccount = cashRes.rows[0]?.account_uuid || null;

      const entryNumber = this._generateNumber('HK');
      const entryDescription = notes || 'হালখাতা বকেয়া আদায়';

      const entryRes = await client.query(
        `INSERT INTO finance.journal_entries (
           tenant_uuid, entry_number, entry_date, description,
           reference_type, total_debit, total_credit, status,
           posted_at, created_by_uuid
         ) VALUES (
           $1, $2, CURRENT_DATE, $3, 'halkhata_payment',
           $4, $4, 'posted', CURRENT_TIMESTAMP, $5
         )
         RETURNING entry_uuid, entry_number, entry_date`,
        [tenantUuid, entryNumber, entryDescription, paymentAmount, userId],
      );
      const entry = entryRes.rows[0];

      // Line 1: credit customer AR account
      await client.query(
        `INSERT INTO finance.journal_entry_lines (
           entry_uuid, account_uuid, line_number, description, credit_amount
         ) VALUES ($1, $2, 1, $3, $4)`,
        [entry.entry_uuid, arAccount, entryDescription, paymentAmount],
      );

      // Line 2 (optional): debit cash account
      if (cashAccount) {
        await client.query(
          `INSERT INTO finance.journal_entry_lines (
             entry_uuid, account_uuid, line_number, description, debit_amount
           ) VALUES ($1, $2, 2, $3, $4)`,
          [entry.entry_uuid, cashAccount, entryDescription, paymentAmount],
        );
      }

      // General ledger: credit reduces the customer's outstanding balance
      const glRes = await client.query(
        `INSERT INTO finance.general_ledger (
           tenant_uuid, account_uuid, transaction_date, entry_uuid,
           reference_type, reference_uuid, description,
           debit_amount, credit_amount, running_balance
         ) VALUES (
           $1, $2, CURRENT_DATE, $3, 'halkhata_payment', $3, $4,
           0, $5, $6
         ) RETURNING ledger_uuid`,
        [tenantUuid, arAccount, entry.entry_uuid, entryDescription, paymentAmount, currentDue - paymentAmount],
      );
      const ledger = glRes.rows[0];

      // If this payment happens within an active halkhata event invitation, mark it attended/paid
      await client.query(
        `UPDATE finance.halkhata_invitations
         SET status = 'attended', attended_at = CURRENT_TIMESTAMP,
             amount_paid = amount_paid + $4, payment_entry_uuid = $3
         WHERE tenant_uuid = $1 AND user_uuid = $2
           AND amount_paid = 0
           AND status IN ('pending', 'accepted')`,
        [tenantUuid, customerUuid, entry.entry_uuid, paymentAmount],
      );

      await client.query('COMMIT');

      return {
        entry_uuid: entry.entry_uuid,
        entry_number: entry.entry_number,
        entry_date: entry.entry_date,
        ledger_uuid: ledger?.ledger_uuid || null,
        customer_uuid: customerUuid,
        amount: paymentAmount,
        previous_balance: currentDue,
        new_balance: Math.max(currentDue - paymentAmount, 0),
      };
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (_) {
        // already rolled back
      }
      throw error;
    } finally {
      client.release();
    }
  }
}

module.exports = HalkhataModel;

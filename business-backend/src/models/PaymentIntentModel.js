const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');

/** monthly = subscription_amount for a month; annual = annual_amount for a year. */
const BILLING_PERIODS = Object.freeze(['monthly', 'annual']);
const BILLING_ACTIONS = Object.freeze(['activate', 'renew', 'upgrade', 'downgrade']);

/**
 * Subscription payments we started with the gateway (core.subscription_payment_intents).
 * The gateway IPN is applied only when it matches an intent, and only once.
 */
class PaymentIntentModel {
  static async create({
    tranId,
    tenantUuid,
    userId,
    planCode,
    amount,
    originalAmount,
    creditAmount,
    billingAction,
    currency = 'BDT',
    billingPeriod = 'monthly',
  }) {
    if (!tranId || typeof tranId !== 'string') throw new Error('Transaction id is required');
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw new Error('Invalid tenant UUID format');
    if (!SecurityUtils.isValidUUID(userId)) throw new Error('Invalid user UUID format');
    if (!planCode) throw new Error('Plan code is required');
    if (!(Number(amount) > 0)) throw new Error('Amount must be greater than zero');
    if (!BILLING_PERIODS.includes(billingPeriod)) throw new Error('Invalid billing period');

    const hasLifecycleFields =
      originalAmount !== undefined || creditAmount !== undefined || billingAction !== undefined;

    if (!hasLifecycleFields) {
      const result = await SafeQuery.execute(`
        INSERT INTO core.subscription_payment_intents
          (tran_id, tenant_uuid, user_id, plan_code, amount, currency_code, billing_period)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
      `, [tranId, tenantUuid, userId, planCode, Number(amount), currency, billingPeriod]);
      return result.rows[0];
    }

    const action = BILLING_ACTIONS.includes(billingAction) ? billingAction : 'upgrade';
    try {
      const result = await SafeQuery.execute(`
        INSERT INTO core.subscription_payment_intents
          (tran_id, tenant_uuid, user_id, plan_code, amount, currency_code, billing_period, original_amount, credit_amount, billing_action)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING *
      `, [
        tranId,
        tenantUuid,
        userId,
        planCode,
        Number(amount),
        currency,
        billingPeriod,
        originalAmount == null ? Number(amount) : Number(originalAmount),
        Number(creditAmount) || 0,
        action,
      ]);
      return result.rows[0];
    } catch (error) {
      // Tolerate a pre-012 database missing the new lifecycle columns.
      if (!error || error.code !== '42703') throw error;
      const fallback = await SafeQuery.execute(`
        INSERT INTO core.subscription_payment_intents
          (tran_id, tenant_uuid, user_id, plan_code, amount, currency_code, billing_period)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
      `, [tranId, tenantUuid, userId, planCode, Number(amount), currency, billingPeriod]);
      return fallback.rows[0];
    }
  }

  static async findByTranId(tranId) {
    const result = await SafeQuery.execute(
      'SELECT * FROM core.subscription_payment_intents WHERE tran_id = $1 LIMIT 1',
      [tranId],
    );
    return result.rows[0] || null;
  }

  /** Flips a pending intent to paid, once. Pass `client` to run inside a transaction. */
  static async markPaid(tranId, valId, client = null) {
    const run = client ? (sql, params) => client.query(sql, params) : (sql, params) => SafeQuery.execute(sql, params);
    const result = await run(`
      UPDATE core.subscription_payment_intents
      SET status = 'paid', gateway_val_id = $2, paid_at = CURRENT_TIMESTAMP
      WHERE tran_id = $1 AND status = 'pending'
      RETURNING *
    `, [tranId, valId]);
    return result.rows[0] || null;
  }
}

module.exports = PaymentIntentModel;
module.exports.BILLING_PERIODS = BILLING_PERIODS;

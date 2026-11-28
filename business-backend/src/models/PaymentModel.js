const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const BusinessScope = require('../utils/businessScope');

/**
 * Payment Model - Handles payment-related database operations
 */
/** Runs a query on a transaction client when given, else on the pool. */
const runner = (client) => (client ? (sql, params) => client.query(sql, params) : (sql, params) => SafeQuery.execute(sql, params));

/**
 * The business a subscription payment is recorded under: the tenant's primary active business.
 * (finance.payments and finance.payment_methods are per business; paying the platform is the tenant's
 * own act, so it goes to the main business.) 400 when the tenant has none.
 */
const primaryBusiness = (tenantUuid, client) => BusinessScope.resolveBusiness(
  tenantUuid,
  null,
  client || { query: (sql, params) => SafeQuery.execute(sql, params) },
);

class PaymentModel {
  /**
   * Ensure payment method exists for tenant
   * @param {string} tenantUuid - Tenant UUID
   * @returns {Promise<void>}
   */
  static async ensurePaymentMethod(tenantUuid, client = null) {
    // Validate UUID
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }

    const businessUuid = await primaryBusiness(tenantUuid, client);
    const query = `
      INSERT INTO finance.payment_methods (payment_method_uuid, tenant_uuid, business_uuid, name, type, is_active)
      SELECT gen_random_uuid(), $1, $2, 'SSLCommerz', 'mobile_banking', true
      WHERE NOT EXISTS (
        SELECT 1 FROM finance.payment_methods WHERE tenant_uuid = $1 AND business_uuid = $2 AND type = 'mobile_banking'
      )
    `;

    await runner(client)(query, [tenantUuid, businessUuid]);
  }

  /**
   * Get payment method UUID for tenant
   * @param {string} tenantUuid - Tenant UUID
   * @returns {Promise<string|null>}
   */
  static async getPaymentMethodUuid(tenantUuid, client = null) {
    // Validate UUID
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }

    const businessUuid = await primaryBusiness(tenantUuid, client);
    const query = `
      SELECT payment_method_uuid
      FROM finance.payment_methods
      WHERE tenant_uuid = $1 AND business_uuid = $2 AND type = 'mobile_banking' AND is_active = true
      LIMIT 1
    `;

    const result = await runner(client)(query, [tenantUuid, businessUuid]);
    return result.rows[0]?.payment_method_uuid || null;
  }

  /**
   * Create payment record
   * @param {Object} paymentData - Payment data
   * @param {string} paymentData.tenantUuid - Tenant UUID
   * @param {string} paymentData.paymentNumber - Payment number
   * @param {string} paymentData.referenceUuid - Reference UUID (usually tenant UUID for subscriptions)
   * @param {number} paymentData.amount - Payment amount
   * @param {string} paymentData.transactionId - Transaction ID from payment gateway
   * @param {string} paymentData.paymentMethodUuid - Payment method UUID
   * @returns {Promise<Object>}
   */
  static async createPayment(paymentData, client = null) {
    const {
      tenantUuid,
      paymentNumber,
      referenceUuid,
      amount,
      transactionId,
      paymentMethodUuid
    } = paymentData;

    // Validate UUIDs
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }

    if (referenceUuid && !SecurityUtils.isValidUUID(referenceUuid)) {
      throw new Error('Invalid reference UUID format');
    }

    if (paymentMethodUuid && !SecurityUtils.isValidUUID(paymentMethodUuid)) {
      throw new Error('Invalid payment method UUID format');
    }

    // Validate and sanitize payment number
    const sanitizedPaymentNumber = SecurityUtils.sanitizeString(paymentNumber || `PAY-${Date.now()}`, { maxLength: 50 });
    
    // Validate and sanitize transaction ID
    const sanitizedTransactionId = SecurityUtils.sanitizeString(transactionId || '', { maxLength: 100 });
    
    // Validate amount
    const validatedAmount = SecurityUtils.validateDecimal(amount, { min: 0 });
    if (validatedAmount === null) {
      throw new Error('Invalid payment amount');
    }

    const businessUuid = await primaryBusiness(tenantUuid, client);
    const query = `
      INSERT INTO finance.payments (
        payment_uuid, tenant_uuid, payment_number, payment_type,
        reference_type, reference_uuid, payment_date, amount,
        payment_method_uuid, transaction_id, notes, business_uuid
      ) VALUES (
        gen_random_uuid(), $1, $2, 'subscription',
        'subscription', $3, CURRENT_DATE, $4,
        $5, $6, 'SSLCommerz payment for subscription', $7
      )
      RETURNING *
    `;

    const result = await runner(client)(query, [
      tenantUuid,
      sanitizedPaymentNumber,
      referenceUuid,
      validatedAmount,
      paymentMethodUuid,
      sanitizedTransactionId,
      businessUuid
    ]);
    
    return result.rows[0];
  }
}

module.exports = PaymentModel;


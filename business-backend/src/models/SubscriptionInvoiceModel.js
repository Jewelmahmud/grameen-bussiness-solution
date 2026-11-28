const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { todayInDhaka } = require('../billing/billingRules');

const SELECT_COLUMNS = `
  invoice_uuid, tenant_uuid, invoice_number, tran_id, plan_code, billing_period,
  billing_action, original_amount, credit_amount, net_amount, currency_code, status,
  period_start::text AS period_start, period_end::text AS period_end,
  issued_at::text AS issued_at, paid_at::text AS paid_at, notes
`;

/**
 * Subscription invoices (core.subscription_invoices).
 * Numbering is serialized per calendar month with pg_advisory_xact_lock.
 */
class SubscriptionInvoiceModel {
  static async create({
    tenantUuid,
    tranId = null,
    planCode,
    billingPeriod = 'monthly',
    billingAction = 'activate',
    originalAmount = 0,
    creditAmount = 0,
    netAmount = 0,
    currencyCode = 'BDT',
    periodStart = null,
    periodEnd = null,
    notes = null,
    today = todayInDhaka(),
  }, client = null) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }
    if (!planCode) {
      throw new Error('planCode is required');
    }

    const execute = async (tx) => {
      const yyyymm = String(today || todayInDhaka()).slice(0, 7).replace('-', '');
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `core.subscription_invoices:${yyyymm}`,
      ]);
      const prefix = `INV-SUB-${yyyymm}-`;
      const seqRes = await tx.query(
        'SELECT COUNT(*)::int AS count FROM core.subscription_invoices WHERE invoice_number LIKE $1',
        [`${prefix}%`],
      );
      const nextSeq = Number(seqRes.rows[0]?.count || 0) + 1;
      const invoiceNumber = `${prefix}${String(nextSeq).padStart(4, '0')}`;

      const insertRes = await tx.query(`
        INSERT INTO core.subscription_invoices (
          tenant_uuid, invoice_number, tran_id, plan_code, billing_period, billing_action,
          original_amount, credit_amount, net_amount, currency_code, status,
          period_start, period_end, paid_at, notes
        )
        VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, 'paid',
          $11::date, $12::date, CURRENT_TIMESTAMP, $13
        )
        RETURNING ${SELECT_COLUMNS}
      `, [
        tenantUuid,
        invoiceNumber,
        tranId,
        String(planCode).slice(0, 50),
        billingPeriod === 'annual' ? 'annual' : 'monthly',
        billingAction,
        Number(originalAmount) || 0,
        Number(creditAmount) || 0,
        Number(netAmount) || 0,
        String(currencyCode || 'BDT').slice(0, 3),
        periodStart || null,
        periodEnd || null,
        notes || null,
      ]);
      return insertRes.rows[0];
    };

    if (client) return execute(client);
    return SafeQuery.transaction(execute);
  }

  static async listByTenant(tenantUuid, { limit = 50 } = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }
    try {
      const result = await SafeQuery.execute(`
        SELECT ${SELECT_COLUMNS}
        FROM core.subscription_invoices
        WHERE tenant_uuid = $1
        ORDER BY issued_at DESC, id DESC
        LIMIT $2
      `, [tenantUuid, Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200)]);
      return result.rows || [];
    } catch (error) {
      // Pre-012 local DB tolerance: table does not exist yet
      if (error && error.code === '42P01') return [];
      throw error;
    }
  }
}

module.exports = SubscriptionInvoiceModel;

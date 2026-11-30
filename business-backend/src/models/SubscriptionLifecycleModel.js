const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const PlanModel = require('./PlanModel');
const SubscriptionInvoiceModel = require('./SubscriptionInvoiceModel');
const {
  TRIAL_DAYS,
  GRACE_DAYS,
  todayInDhaka,
  addDays,
} = require('../billing/billingRules');

/**
 * Tenant subscription lifecycle operations (status, trial, grace period,
 * renewal, and credit-covered plan switches).
 */
class SubscriptionLifecycleModel {
  static async getCurrentForTenant(tenantUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }
    try {
      const result = await SafeQuery.execute(`
        SELECT t.tenant_uuid,
               COALESCE(t.plan_code, 'vendor_free') AS plan_code,
               t.subscription_plan,
               t.subscription_status,
               t.subscription_amount,
               t.subscription_currency_code,
               t.subscription_start_date::text AS subscription_start_date,
               t.subscription_end_date::text AS subscription_end_date,
               t.billing_period,
               t.trial_ends_at::text AS trial_ends_at,
               t.trial_used_at::text AS trial_used_at,
               t.grace_ends_at::text AS grace_ends_at,
               t.requested_plan_code,
               p.plan_uuid,
               p.name AS plan_name,
               p.name_en AS plan_name_en,
               p.subscription_amount AS plan_amount,
               p.annual_amount AS plan_annual_amount,
               p.features,
               p.limits
        FROM core.tenants t
        LEFT JOIN core.subscription_plans p ON p.code = COALESCE(t.plan_code, 'vendor_free')
        WHERE t.tenant_uuid = $1
        LIMIT 1
      `, [tenantUuid]);
      return result.rows[0] || null;
    } catch (error) {
      // Tolerate a pre-012 database missing the new lifecycle columns.
      if (!error || error.code !== '42703') throw error;
      const fallback = await SafeQuery.execute(`
        SELECT t.tenant_uuid,
               COALESCE(t.plan_code, 'vendor_free') AS plan_code,
               t.subscription_plan,
               t.subscription_status,
               t.subscription_amount,
               t.subscription_currency_code,
               t.subscription_start_date::text AS subscription_start_date,
               t.subscription_end_date::text AS subscription_end_date,
               t.requested_plan_code,
               'monthly'::text AS billing_period,
               NULL::text AS trial_ends_at,
               NULL::text AS trial_used_at,
               NULL::text AS grace_ends_at,
               p.plan_uuid,
               p.name AS plan_name,
               p.name_en AS plan_name_en,
               p.subscription_amount AS plan_amount,
               p.annual_amount AS plan_annual_amount,
               p.features,
               p.limits
        FROM core.tenants t
        LEFT JOIN core.subscription_plans p ON p.code = COALESCE(t.plan_code, 'vendor_free')
        WHERE t.tenant_uuid = $1
        LIMIT 1
      `, [tenantUuid]);
      return fallback.rows[0] || null;
    }
  }

  /**
   * Syncs billing_period and grace_ends_at right after BusinessModel.updateSubscriptionPlan.
   * Silently no-ops if migration 012 columns are not present yet.
   */
  static async syncBillingPeriodAndGrace(tenantUuid, period = 'monthly', client = null) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }
    const normalizedPeriod = period === 'annual' ? 'annual' : 'monthly';
    const run = client
      ? (sql, params) => client.query(sql, params)
      : (sql, params) => SafeQuery.execute(sql, params);

    try {
      const res = await run(`
        UPDATE core.tenants
        SET billing_period = $2,
            grace_ends_at = CASE
              WHEN subscription_end_date IS NOT NULL THEN (subscription_end_date + $3::integer)
              ELSE NULL
            END,
            trial_ends_at = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE tenant_uuid = $1
        RETURNING tenant_uuid,
                  plan_code,
                  billing_period,
                  subscription_start_date::text AS subscription_start_date,
                  subscription_end_date::text AS subscription_end_date,
                  grace_ends_at::text AS grace_ends_at
      `, [tenantUuid, normalizedPeriod, GRACE_DAYS]);
      return res.rows[0] || null;
    } catch (error) {
      if (error && error.code === '42703') return null;
      throw error;
    }
  }

  /**
   * Starts a one-time 14-day free trial on a paid plan for an eligible free tenant.
   */
  static async startTrial(tenantUuid, planCode) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }

    const plan = await PlanModel.getByCode(String(planCode || ''));
    if (!plan) {
      const err = new Error('প্ল্যান পাওয়া যায়নি');
      err.statusCode = 404;
      throw err;
    }
    if (!(Number(plan.subscription_amount) > 0)) {
      const err = new Error('ফ্রি প্ল্যানে ট্রায়াল প্রয়োজন নেই');
      err.statusCode = 400;
      throw err;
    }

    return SafeQuery.transaction(async (client) => {
      const lockRes = await client.query(`
        SELECT tenant_uuid, plan_code, subscription_status, trial_used_at
        FROM core.tenants
        WHERE tenant_uuid = $1
        FOR UPDATE
      `, [tenantUuid]);

      const tenant = lockRes.rows[0];
      if (!tenant) {
        const err = new Error('টেন্যান্ট পাওয়া যায়নি');
        err.statusCode = 404;
        throw err;
      }
      if (tenant.trial_used_at) {
        const err = new Error('আপনি ইতিমধ্যে ফ্রি ট্রায়াল ব্যবহার করেছেন');
        err.statusCode = 409;
        throw err;
      }
      if (tenant.plan_code && tenant.plan_code !== 'vendor_free') {
        const err = new Error('আপনি ইতিমধ্যে একটি পেইড প্ল্যানে আছেন');
        err.statusCode = 409;
        throw err;
      }

      const start = todayInDhaka();
      const end = addDays(start, TRIAL_DAYS);

      const updated = await client.query(`
        UPDATE core.tenants
        SET plan_code = $2,
            subscription_status = 'trial',
            billing_period = 'monthly',
            subscription_start_date = $3::date,
            subscription_end_date = $4::date,
            trial_ends_at = $4::date,
            trial_used_at = CURRENT_TIMESTAMP,
            grace_ends_at = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE tenant_uuid = $1
        RETURNING tenant_uuid,
                  plan_code,
                  subscription_status,
                  billing_period,
                  subscription_start_date::text AS subscription_start_date,
                  subscription_end_date::text AS subscription_end_date,
                  trial_ends_at::text AS trial_ends_at
      `, [tenantUuid, plan.code, start, end]);

      const invoice = await SubscriptionInvoiceModel.create({
        tenantUuid,
        planCode: plan.code,
        billingPeriod: 'monthly',
        billingAction: 'trial',
        originalAmount: 0,
        creditAmount: 0,
        netAmount: 0,
        periodStart: start,
        periodEnd: end,
        notes: `${TRIAL_DAYS} দিনের ফ্রি ট্রায়াল`,
        today: start,
      }, client);

      return {
        ...updated.rows[0],
        invoice,
      };
    });
  }

  /**
   * Switches a tenant's plan immediately when unused-days credit covers the full target price.
   */
  static async applyCreditCoveredSwitch(tenantUuid, planCode, period = 'monthly', quote = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }

    const normalizedPeriod = period === 'annual' ? 'annual' : 'monthly';
    const start = quote.newStartDate || todayInDhaka();
    const end = quote.newEndDate || null;
    const graceEnd = end ? addDays(end, GRACE_DAYS) : null;

    return SafeQuery.transaction(async (client) => {
      const updated = await client.query(`
        UPDATE core.tenants
        SET plan_code = $2,
            subscription_status = 'active',
            billing_period = $3,
            subscription_start_date = $4::date,
            subscription_end_date = $5::date,
            grace_ends_at = $6::date,
            trial_ends_at = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE tenant_uuid = $1
          AND EXISTS (SELECT 1 FROM core.subscription_plans WHERE code = $2 AND is_active = true)
        RETURNING tenant_uuid,
                  plan_code,
                  subscription_status,
                  billing_period,
                  subscription_start_date::text AS subscription_start_date,
                  subscription_end_date::text AS subscription_end_date,
                  grace_ends_at::text AS grace_ends_at
      `, [tenantUuid, String(planCode).slice(0, 50), normalizedPeriod, start, end, graceEnd]);

      if (updated.rows.length === 0) {
        const err = new Error('প্ল্যান বা টেন্যান্ট পাওয়া যায়নি');
        err.statusCode = 404;
        throw err;
      }

      const invoice = await SubscriptionInvoiceModel.create({
        tenantUuid,
        planCode,
        billingPeriod: normalizedPeriod,
        billingAction: quote.action || 'downgrade',
        originalAmount: Number(quote.originalAmount || 0),
        creditAmount: Number(quote.creditAmount || 0),
        netAmount: 0,
        periodStart: start,
        periodEnd: end,
        notes: 'অব্যবহৃত দিনের ক্রেডিট সমন্বয়',
        today: start,
      }, client);

      return {
        ...updated.rows[0],
        invoice,
      };
    });
  }
}

module.exports = SubscriptionLifecycleModel;

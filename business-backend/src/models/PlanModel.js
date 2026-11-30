const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');

const COLUMNS = `code, name, name_en, audience, subscription_amount, annual_amount,
  features, limits, is_popular, display_order, is_active`;

/** Subscription plans (core.subscription_plans) and the plan a tenant is on (core.tenants.plan_code). */
class PlanModel {
  static async listActive() {
    const result = await SafeQuery.execute(
      `SELECT ${COLUMNS} FROM core.subscription_plans WHERE is_active = true ORDER BY display_order ASC`,
    );
    return result.rows;
  }

  /** Active plan by code, or null. */
  static async getByCode(code) {
    if (!code || typeof code !== 'string') return null;
    const result = await SafeQuery.execute(
      `SELECT ${COLUMNS} FROM core.subscription_plans WHERE code = $1 AND is_active = true LIMIT 1`,
      [code.trim().slice(0, 50)],
    );
    return result.rows[0] || null;
  }

  /** Plan row + subscription lifecycle fields of a tenant (no plan_code: the free plan); null for an unknown tenant. */
  static async getForTenant(tenantUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw new Error('Invalid tenant UUID format');
    try {
      const result = await SafeQuery.execute(`
        SELECT p.code, p.name, p.name_en, p.subscription_amount, p.annual_amount, p.features, p.limits,
               t.subscription_status,
               t.subscription_start_date::text AS subscription_start_date,
               t.subscription_end_date::text AS subscription_end_date,
               t.billing_period,
               t.trial_ends_at::text AS trial_ends_at,
               t.trial_used_at::text AS trial_used_at,
               t.grace_ends_at::text AS grace_ends_at
        FROM core.tenants t
        JOIN core.subscription_plans p ON p.code = COALESCE(t.plan_code, 'vendor_free')
        WHERE t.tenant_uuid = $1
        LIMIT 1
      `, [tenantUuid]);
      return result.rows[0] || null;
    } catch (error) {
      if (!error || error.code !== '42703') throw error;
      const fallback = await SafeQuery.execute(`
        SELECT p.code, p.name, p.name_en, p.subscription_amount, p.annual_amount, p.features, p.limits,
               t.subscription_status,
               t.subscription_start_date::text AS subscription_start_date,
               t.subscription_end_date::text AS subscription_end_date,
               'monthly'::text AS billing_period,
               NULL::text AS trial_ends_at,
               NULL::text AS trial_used_at,
               NULL::text AS grace_ends_at
        FROM core.tenants t
        JOIN core.subscription_plans p ON p.code = COALESCE(t.plan_code, 'vendor_free')
        WHERE t.tenant_uuid = $1
        LIMIT 1
      `, [tenantUuid]);
      return fallback.rows[0] || null;
    }
  }

  /** Plan the vendor picked at sign-up (core.tenants.requested_plan_code), or null. */
  static async getRequestedPlanCode(tenantUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw new Error('Invalid tenant UUID format');
    const result = await SafeQuery.execute(
      'SELECT requested_plan_code FROM core.tenants WHERE tenant_uuid = $1 LIMIT 1',
      [tenantUuid],
    );
    return result.rows[0]?.requested_plan_code || null;
  }

  static async countTenantProducts(tenantUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw new Error('Invalid tenant UUID format');
    const result = await SafeQuery.execute(
      'SELECT COUNT(*)::int AS count FROM catalog.products WHERE tenant_uuid = $1',
      [tenantUuid],
    );
    return Number(result.rows[0]?.count || 0);
  }
}

module.exports = PlanModel;

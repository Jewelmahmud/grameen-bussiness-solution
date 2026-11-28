const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');

/**
 * Business Model - Handles business-related database operations
 */
class BusinessModel {
  /**
   * Get all active business types
   * @returns {Promise<Array>}
   */
  static async getBusinessTypes() {
    const query = `
      SELECT business_type_uuid, name, description, icon, is_active
      FROM business.business_types
      WHERE is_active = true
      ORDER BY name
    `;
    
    const result = await SafeQuery.execute(query);
    return result.rows;
  }

  /**
   * Get business type by UUID
   * @param {string} businessTypeUuid - Business type UUID
   * @returns {Promise<Object|null>}
   */
  static async getBusinessTypeByUuid(businessTypeUuid) {
    // Validate UUID
    if (!SecurityUtils.isValidUUID(businessTypeUuid)) {
      throw new Error('Invalid business type UUID format');
    }

    const query = `
      SELECT business_type_uuid, name, description, icon, is_active
      FROM business.business_types
      WHERE business_type_uuid = $1 AND is_active = true
    `;
    
    const result = await SafeQuery.execute(query, [businessTypeUuid]);
    return result.rows[0] || null;
  }

  /**
   * Get tenant details including business information
   * @param {string} companyId - Company ID from auth server (optional)
   * @param {string} userId - User ID from auth server
   * @returns {Promise<Object|null>} - Tenant and business details
   */
  static async getTenantDetails(companyId, userId) {
    if (!userId) {
      return null;
    }

    if (!SecurityUtils.isValidUUID(userId)) {
      throw new Error('Invalid user ID UUID format');
    }

    // First: tenant row linked directly to this user_id (ignore company_id filter here)
    let query = `
      SELECT t.tenant_uuid, t.subscription_plan, t.subscription_status, 
             t.subscription_start_date, t.subscription_end_date, t.company_id
      FROM core.tenants t
      WHERE t.user_id = $1
    `;
    query += ` ORDER BY t.created_at DESC LIMIT 1`;

    // Only the user's own tenant. No company fallback: every vendor shares the Grameen Bazaar
    // company, so "a tenant of the company" is another vendor's tenant.
    const tenantResult = await SafeQuery.execute(query, [userId]);

    if (!tenantResult || tenantResult.rows.length === 0) {
      return null;
    }

    const tenant = tenantResult.rows[0];
    const tenantUuid = tenant.tenant_uuid;

    const businessResult = await SafeQuery.execute(`
      SELECT business_uuid, business_type_uuid, business_name, business_name_en
      FROM business.businesses
      WHERE tenant_uuid = $1
      ORDER BY created_at DESC
      LIMIT 1
    `, [tenantUuid]);

    const business = businessResult.rows.length > 0 ? businessResult.rows[0] : null;

    return {
      tenant: {
        tenant_uuid: tenant.tenant_uuid,
        subscription_plan: tenant.subscription_plan,
        subscription_status: tenant.subscription_status
      },
      business: business ? {
        business_uuid: business.business_uuid,
        business_type_uuid: business.business_type_uuid,
        business_name: business.business_name,
        business_name_en: business.business_name_en
      } : null
    };
  }

  /**
   * Put a tenant on a plan (core.tenants.plan_code → core.subscription_plans.code).
   * Callers decide whether the change is allowed (payment IPN, free-plan switch).
   * @param {string} tenantUuid
   * @param {string} planCode - an active plan code, e.g. vendor_free, dokandar
   * @returns {Promise<Object>} updated tenant row
   */
  static async updateSubscriptionPlan(tenantUuid, planCode, period = 'monthly', client = null) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }
    // Fixed map: the interval is never built from caller input.
    const interval = period === 'annual' ? '1 year' : '1 month';
    const run = client ? (sql, params) => client.query(sql, params) : (sql, params) => SafeQuery.execute(sql, params);

    // Paying again for the same plan while it is still running adds the time on top;
    // a different (or lapsed) plan starts today. (Proration between plans is out of scope.)
    const result = await run(`
      UPDATE core.tenants
      SET plan_code = $1,
          subscription_status = 'active',
          subscription_start_date = CASE WHEN plan_code = $1 AND subscription_end_date >= CURRENT_DATE THEN subscription_start_date ELSE CURRENT_DATE END,
          subscription_end_date = (CASE WHEN plan_code = $1 AND subscription_end_date >= CURRENT_DATE THEN subscription_end_date ELSE CURRENT_DATE END) + $3::interval,
          updated_at = CURRENT_TIMESTAMP
      WHERE tenant_uuid = $2
        AND EXISTS (SELECT 1 FROM core.subscription_plans WHERE code = $1 AND is_active = true)
      RETURNING *
    `, [String(planCode || '').slice(0, 50), tenantUuid, interval]);

    if (result.rows.length === 0) {
      throw new Error('Unknown or retired plan, or tenant not found');
    }

    return result.rows[0];
  }
}

module.exports = BusinessModel;


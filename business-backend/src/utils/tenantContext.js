const TenantSettingsModel = require('../models/TenantSettingsModel');
const TenantModel = require('../models/TenantModel');
const SecurityUtils = require('./security');

/**
 * TenantContext - shared helpers to resolve the tenant a request operates on
 * and to enforce basic per-role access rules that all tenant-scoped
 * routes (sales, pos, reports, finance/halkhata, modules) share.
 *
 * Resolution order:
 *   1. tenant_uuid / tenantUuid from the request (query or body) - admins may use
 *      any tenant; tenant/vendor roles may only use their own tenant.
 *   2. The tenant linked to the authenticated user (core.tenant_settings).
 *   3. For admin-like users without their own tenant: the fallback tenant
 *      stored in GRAMEEN_BAZAAR_ID (company_id lookup) when enabled.
 */
class TenantContext {
  static ADMIN_ROLES = [
    'admin',
    'super_admin',
    'grameen_bazaar_admin',
  ];

  static TENANT_VENDOR_ROLES = [
    'grameen_bazaar_tenant',
    'grameen_bazaar_vendor',
  ];

  static READ_ONLY_ROLES = [
    'grameen_bazaar_support',
    'support_agent',
    'support_supervisor',
    'support_manager',
  ];

  /** Check if an authenticated user has at least one of the given roles */
  static userHasRole(user, roleNames = []) {
    if (!user || !Array.isArray(user.roles)) return false;
    const normalized = roleNames.map((r) => String(r).toLowerCase());

    return user.roles.some((role) => {
      if (!role) return false;

      const candidates = [
        role.name,
        role.roleName,
        role.code,
        role.slug,
      ]
        .filter((v) => v !== undefined && v !== null)
        .map((v) => String(v).toLowerCase());

      return candidates.some((c) => normalized.includes(c));
    });
  }

  static isAdminLike(user) {
    return this.userHasRole(user, this.ADMIN_ROLES);
  }

  static isTenantVendor(user) {
    return this.userHasRole(user, this.TENANT_VENDOR_ROLES);
  }

  static canRead(user) {
    return this.isAdminLike(user) || this.isTenantVendor(user) || this.userHasRole(user, this.READ_ONLY_ROLES);
  }

  static canWrite(user) {
    return this.isAdminLike(user) || this.isTenantVendor(user);
  }

  /**
   * Resolve the tenant UUID the request is allowed to operate on.
   * Throws an Error with a statusCode the controller can surface.
   * @param {Object} req
   * @param {Object} options
   * @param {boolean} [options.requireWrite=true] - reject read-only roles for writes
   * @returns {Promise<{tenantUuid: string, tenant:null|Object}>}
   */
  static async resolve(req, { requireWrite = true } = {}) {
    const user = req.user;
    if (!user || !user.id) {
      const err = new Error('অনুমোদিত নয় - ব্যবহারকারী তথ্য পাওয়া যায়নি');
      err.statusCode = 401;
      throw err;
    }

    if (requireWrite && !this.canWrite(user)) {
      const err = new Error('আপনার এই রিসোর্সে পরিবর্তনের অনুমতি নেই');
      err.statusCode = 403;
      throw err;
    }

    const isAdminLike = this.isAdminLike(user);
    const explicit =
      req.body?.tenant_uuid || req.body?.tenantUuid ||
      req.query?.tenant_uuid || req.query?.tenantUuid || null;

    // Only admins may pick an arbitrary tenant explicitly
    if (explicit && !SecurityUtils.isValidUUID(explicit)) {
      const err = new Error('অবৈধ tenant UUID ফরম্যাট');
      err.statusCode = 400;
      throw err;
    }

    let tenantUuid = null;

    if (explicit && isAdminLike) {
      tenantUuid = explicit;
    } else if (explicit && this.isTenantVendor(user)) {
      // tenant/vendor may only act on their own tenant
      const own = await TenantSettingsModel.getTenantUuidForUser(user.id);
      if (!own || own !== explicit) {
        tenantUuid = own;
      } else {
        tenantUuid = explicit;
      }
    }

    if (!tenantUuid) {
      tenantUuid = await TenantSettingsModel.getTenantUuidForUser(user.id);
    }

    if (!tenantUuid && isAdminLike && process.env.GRAMEEN_BAZAAR_ID) {
      // Fallback: first tenant of the configured default company
      try {
        const tenants = await TenantModel.getByCompanyId(process.env.GRAMEEN_BAZAAR_ID);
        if (Array.isArray(tenants) && tenants.length > 0 && tenants[0].tenant_uuid) {
          tenantUuid = tenants[0].tenant_uuid;
        }
      } catch (tenantError) {
        console.warn('[TenantContext] company fallback lookup failed:', tenantError.message);
      }
    }

    if (!tenantUuid) {
      const err = new Error(
        'টেন্যান্ট শনাক্ত করা যায়নি - tenant_uuid প্রদান করুন',
      );
      err.statusCode = 400;
      throw err;
    }

    return { tenantUuid };
  }

  /** Standard error surface for controllers */
  static sendError(res, error, defaultMessage = 'সার্ভার ত্রুটি') {
    const statusCode = error.statusCode || (error.message && /অনুমোদ/i.test(error.message) ? 401 : 500) || 500;
    console.error('[TenantContext]', error.message);
    return res.status(statusCode).json({
      success: false,
      message: error.message || defaultMessage,
    });
  }
}

module.exports = TenantContext;

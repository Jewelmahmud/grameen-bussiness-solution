const TenantSettingsModel = require('../models/TenantSettingsModel');
const TenantModel = require('../models/TenantModel');
const SecurityUtils = require('./security');
const Roles = require('../auth/roles');
const BusinessScope = require('./businessScope');
const MemberModel = require('../models/MemberModel');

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
  /** Check if an authenticated user has at least one of the given roles */
  static userHasRole(user, roleNames = []) {
    return Roles.hasRole(user, roleNames);
  }

  static isAdminLike(user) {
    return Roles.isPlatformAdmin(user);
  }

  static isTenantVendor(user) {
    return Roles.hasRole(user, Roles.TENANT_WRITE_ROLES);
  }

  static canRead(user) {
    return Roles.canReadTenant(user);
  }

  static canWrite(user) {
    return Roles.canWriteTenant(user);
  }

  /**
   * The staff membership of the caller (core.tenant_members), or null. Owners, vendors, platform admins
   * and support roles are not looked up. Cached on the request as req.member.
   */
  static async memberOf(req) {
    const user = req.user;
    if (!user || !user.id || Roles.canReadTenant(user)) return null;
    if (req.member === undefined) req.member = await MemberModel.findActiveByUser(user.id);
    return req.member;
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

    // Staff work in the tenant of their membership; they cannot pick another one.
    const member = await this.memberOf(req);
    if (member) return { tenantUuid: member.tenant_uuid };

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

  /**
   * Tenant plus the active business (X-Business-Id, else the primary business).
   * Use this for every business-owned resource (books, customers, suppliers, sales ...).
   * @returns {Promise<{tenantUuid: string, businessUuid: string}>}
   */
  static async resolveScope(req, options = {}) {
    const { tenantUuid } = await this.resolve(req, options);
    let requested = BusinessScope.requestedBusiness(req);
    // A member tied to one business may only work in it.
    const member = req.member || null;
    if (member && member.business_uuid) {
      if (requested && requested !== member.business_uuid) {
        const err = new Error('এই ব্যবসায় আপনার প্রবেশাধিকার নেই');
        err.statusCode = 403;
        throw err;
      }
      requested = member.business_uuid;
    }
    const businessUuid = await BusinessScope.resolveBusiness(tenantUuid, requested);
    return { tenantUuid, businessUuid };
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

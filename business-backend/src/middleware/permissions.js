const Roles = require('../auth/roles');
const Permissions = require('../auth/permissions');
const TenantContext = require('../utils/tenantContext');

/**
 * Role check for staff (core.tenant_members). Owners, vendors and platform admins are never blocked here;
 * a person with no membership is left to the checks that already exist (support roles, tenant guards).
 * `module` is a name from auth/permissions.js; the finance mount splits into finance / halkhata by path.
 */
function requirePermission(module) {
  return async (req, res, next) => {
    if (!req.user || !req.user.id) return next();
    if (Roles.isPlatformAdmin(req.user) || Roles.hasRole(req.user, Roles.TENANT_WRITE_ROLES)) return next();
    try {
      const member = await TenantContext.memberOf(req);
      if (!member) return next();
      const mod = module === 'finance' ? Permissions.financeModuleOf(req) : module;
      const action = Permissions.actionOf(mod, req);
      if (Permissions.can(member.role, mod, action)) return next();
      return res.status(403).json({
        success: false,
        code: 'PERMISSION_DENIED',
        module: mod,
        action,
        message: 'আপনার এই কাজের অনুমতি নেই',
      });
    } catch (error) {
      return TenantContext.sendError(res, error);
    }
  };
}

module.exports = { requirePermission };

const TenantContext = require('../utils/tenantContext');
const CatalogOwnership = require('../utils/catalogOwnership');

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Router-level guard for tenant-owned catalog routes.
 * - Requires an authenticated user with read (GET) or write (other methods) rights.
 * - Resolves the tenant on the server and overwrites any tenant_uuid the client sent,
 *   so non-admins can only ever act on their own tenant.
 */
async function resolveCatalogTenant(req, res, next) {
  try {
    const isRead = READ_METHODS.has(req.method);
    if (req.user && isRead && !TenantContext.canRead(req.user)) {
      return res.status(403).json({ success: false, message: 'আপনার এই রিসোর্সে প্রবেশাধিকার নেই' });
    }

    const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: !isRead });
    req.tenantUuid = tenantUuid;

    req.query.tenant_uuid = tenantUuid;
    delete req.query.tenantUuid;
    if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
      req.body.tenant_uuid = tenantUuid;
      delete req.body.tenantUuid;
    }
    return next();
  } catch (error) {
    return TenantContext.sendError(res, error);
  }
}

/**
 * Builds a router.param handler that answers 404 when the addressed row
 * does not exist or belongs to another tenant.
 */
function requireOwned(resource) {
  return async (req, res, next, id) => {
    try {
      const owner = await CatalogOwnership.ownerTenant(resource, id);
      if (!owner || owner !== req.tenantUuid) {
        return res.status(404).json({ success: false, message: 'পাওয়া যায়নি' });
      }
      return next();
    } catch (error) {
      return TenantContext.sendError(res, error);
    }
  };
}

module.exports = { resolveCatalogTenant, requireOwned };

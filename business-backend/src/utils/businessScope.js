/**
 * The active business of a request (industry-platform-plan.md Phase 1, ADR-011).
 * A tenant owns one or more businesses; each has its own books, customers and suppliers, so every
 * business-owned query runs on a scope { tenantUuid, businessUuid }.
 */
const pool = require('../config/database');
const SecurityUtils = require('./security');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** The business a request asks for: X-Business-Id header, else business_uuid from old clients. */
function requestedBusiness(req) {
  const header = req.headers && req.headers['x-business-id'];
  if (header) return String(header).trim();
  return (req.body && req.body.business_uuid) || (req.query && req.query.business_uuid) || null;
}

/**
 * The tenant's business to work on. A requested business must be this tenant's and active (403);
 * nothing requested means the primary active business.
 */
async function resolveBusiness(tenantUuid, requested, db = pool) {
  if (requested) {
    if (!SecurityUtils.isValidUUID(requested)) throw fail(400, 'অবৈধ ব্যবসা আইডি');
    const res = await db.query(
      `SELECT business_uuid FROM business.businesses
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true`,
      [tenantUuid, requested],
    );
    if (!res.rows[0]) throw fail(403, 'এই ব্যবসায় আপনার প্রবেশাধিকার নেই');
    return res.rows[0].business_uuid;
  }
  const res = await db.query(
    `SELECT business_uuid FROM business.businesses
     WHERE tenant_uuid = $1 AND is_active = true
     ORDER BY is_primary DESC, created_at ASC
     LIMIT 1`,
    [tenantUuid],
  );
  if (!res.rows[0]) throw fail(400, 'কোনো সক্রিয় ব্যবসা পাওয়া যায়নি');
  return res.rows[0].business_uuid;
}

/** Models call this first: a scope without a business must never fall back to "all businesses". */
function assertScope(scope) {
  if (!scope || typeof scope !== 'object' || !scope.tenantUuid || !scope.businessUuid) {
    throw fail(500, 'scope required');
  }
  return scope;
}

module.exports = { requestedBusiness, resolveBusiness, assertScope };

/**
 * /api/v1/daraz: the owner's Daraz connection. The rules live in daraz/connectionService; this maps requests
 * to it and its errors to responses.
 */
const { buildDarazService } = require('../daraz/buildService');
const { DarazError } = require('../daraz/client');
const { loadEntitlements } = require('../middleware/entitlements');
const { hasFeature } = require('../plans/entitlements');
const Roles = require('../auth/roles');
const TenantContext = require('../utils/tenantContext');

const FAILED = 'Daraz-এর কাজটি করা যায়নি';
const DARAZ_REFUSED = 'Daraz অনুরোধটি সম্পন্ন করতে পারেনি';
const DISABLED = 'Daraz সংযোগ সুবিধা এখন বন্ধ আছে';
const NOT_CONFIGURED = 'Daraz সংযোগ সুবিধার সেটিং অসম্পূর্ণ। সহায়তা কেন্দ্রে যোগাযোগ করুন';

const fail = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });

// Built on the first request, then kept for the life of the process.
let built = null;
function daraz() {
  if (!built) built = buildDarazService();
  return built;
}

/**
 * Daraz and service errors, and refusals with a status below 500, are for the user. Anything else is
 * logged and answered with a general message.
 */
function sendError(res, error) {
  if (error instanceof DarazError) {
    console.error('[daraz]', 'DARAZ_API_ERROR', error.message);
    return res.status(502).json({
      success: false, code: 'DARAZ_API_ERROR', message: `${DARAZ_REFUSED}: ${error.message}`,
    });
  }
  const { statusCode, code, message } = error;
  const fromService = String(code || '').startsWith('DARAZ_');
  if (statusCode && (fromService || statusCode < 500)) {
    if (statusCode >= 500) console.error('[daraz]', code, message);
    return res.status(statusCode).json({ success: false, ...(code && { code }), message });
  }
  console.error('[daraz]', message);
  return res.status(500).json({ success: false, message: FAILED });
}

/**
 * The route answers 503 while the integration is switched off or incompletely set up, unless `anySetup` is
 * true: for work that needs no app key, secret or token key.
 */
const handle = (work, { anySetup = false } = {}) => async (req, res) => {
  try {
    const { config, service } = daraz();
    if (!anySetup) {
      if (!config.enabled) throw fail(503, 'DARAZ_DISABLED', DISABLED);
      if (!config.ready) throw fail(503, 'DARAZ_NOT_CONFIGURED', NOT_CONFIGURED);
    }
    return res.json({ success: true, data: await work(service, req, config) });
  } catch (error) { return sendError(res, error); }
};

/** The same answer the plan gate of the other routes gives. */
const planIncludesDaraz = async (req) => Roles.isPlatformAdmin(req.user)
  || hasFeature(await loadEntitlements(req), 'daraz');

const scopeOf = (req, requireWrite = true) => TenantContext.resolveScope(req, { requireWrite });

/**
 * The tenant of the signed-in user, for a call whose business comes from the stored sign-in state.
 * The request body is left out, so a tenant named in it is never used.
 */
const sessionTenantOf = async ({ user, member, query }) => (
  await TenantContext.resolve({ user, member, query })
).tenantUuid;

module.exports = {
  // `enabled` is false also for an incomplete setup: connecting and settings would answer 503.
  status: handle(async (service, req, config) => ({
    ...await service.getStatus(await scopeOf(req, false)),
    enabled: config.ready,
    allowed: await planIncludesDaraz(req),
  }), { anySetup: true }),

  startConnect: handle(async (service, req) => service.startConnect({
    scope: await scopeOf(req), userId: req.user.id, termsVersion: req.body?.terms_version,
  })),

  completeConnect: handle(async (service, req) => service.completeConnect({
    tenantUuid: await sessionTenantOf(req),
    userId: req.user.id,
    code: req.body?.code,
    state: req.body?.state,
  })),

  updateSettings: handle(async (service, req) => service.updateSettings(await scopeOf(req), {
    warehouseUuid: req.body?.warehouse_uuid, stockBuffer: req.body?.stock_buffer,
  })),

  disconnect: handle(
    async (service, req) => service.disconnect(await scopeOf(req), req.user.id),
    { anySetup: true },
  ),

  /** For tests: the next request reads the environment again. */
  resetService() { built = null; },
};

/**
 * "More features": optional modules of the active business. Base path: /api/v1/business-features
 *   GET /          The optional packs and whether each is on (anyone of the tenant)
 *   PUT /:packId   Switch one on or off, body { enabled: boolean } (owner)
 */
const express = require('express');
const BusinessFeatureModel = require('../models/BusinessFeatureModel');
const TenantContext = require('../utils/tenantContext');
const Roles = require('../auth/roles');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

const router = express.Router();
router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** Staff may read; only the owner (or the platform) may change. */
const handle = (work, message, { write = false } = {}) => async (req, res) => {
  try {
    const member = await TenantContext.memberOf(req);
    if (!member && !Roles.canReadTenant(req.user)) throw fail(403, 'আপনার এই কাজের অনুমতি নেই');
    if (write && member) throw fail(403, 'এই সেটিংস শুধু মালিক বদলাতে পারেন');
    const scope = await TenantContext.resolveScope(req, { requireWrite: write });
    res.json({ success: true, data: await work(scope, req) });
  } catch (e) { TenantContext.sendError(res, e, message); }
};

router.get('/', handle((scope) => BusinessFeatureModel.get(scope), 'সুবিধার তালিকা লোড করতে ব্যর্থ'));
router.put('/:packId', handle(
  (scope, req) => BusinessFeatureModel.setPack(scope, req.params.packId, (req.body || {}).enabled, req.user.id),
  'সুবিধা বদলাতে ব্যর্থ',
  { write: true },
));

module.exports = router;

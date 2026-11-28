/**
 * Per business settings (Phase 5 item 10). Base path: /api/v1/business-settings
 *   GET    /                          Settings, holidays, branches, warehouses (anyone of the tenant: printing needs it)
 *   PUT    /                          Invoice prefix and texts, weekly off days (owner)
 *   POST   /holidays                  Add a holiday (owner)
 *   DELETE /holidays/:holidayUuid     Remove one (owner)
 *   PUT    /warehouses/:warehouseUuid Put a warehouse in a branch (owner)
 */
const express = require('express');
const BusinessSettingsModel = require('../models/BusinessSettingsModel');
const TenantContext = require('../utils/tenantContext');
const Roles = require('../auth/roles');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

const router = express.Router();
router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** Staff may read; only the owner (or the platform) may change. */
const handle = (work, message, { write = false, status = 200 } = {}) => async (req, res) => {
  try {
    const member = await TenantContext.memberOf(req);
    if (!member && !Roles.canReadTenant(req.user)) throw fail(403, 'আপনার এই কাজের অনুমতি নেই');
    if (write && member) throw fail(403, 'এই সেটিংস শুধু মালিক বদলাতে পারেন');
    const scope = await TenantContext.resolveScope(req, { requireWrite: write });
    res.status(status).json({ success: true, data: await work(scope, req) });
  } catch (e) { TenantContext.sendError(res, e, message); }
};

router.get('/', handle((scope) => BusinessSettingsModel.get(scope), 'সেটিংস লোড করতে ব্যর্থ'));
router.put('/', handle((scope, req) => BusinessSettingsModel.save(scope, req.body || {}, req.user.id), 'সেটিংস সংরক্ষণ করতে ব্যর্থ', { write: true }));
router.post('/holidays', handle(
  (scope, req) => BusinessSettingsModel.addHoliday(scope, req.body || {}, req.user.id), 'ছুটি যোগ করতে ব্যর্থ', { write: true, status: 201 },
));
router.delete('/holidays/:holidayUuid', handle(
  (scope, req) => BusinessSettingsModel.deleteHoliday(scope, req.params.holidayUuid), 'ছুটি মুছতে ব্যর্থ', { write: true },
));
router.put('/warehouses/:warehouseUuid', handle(
  (scope, req) => BusinessSettingsModel.setWarehouseBranch(scope, req.params.warehouseUuid, req.body || {}), 'গুদামের শাখা বদলাতে ব্যর্থ', { write: true },
));

module.exports = router;

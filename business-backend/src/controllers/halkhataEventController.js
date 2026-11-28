const HalkhataEventModel = require('../models/HalkhataEventModel');
const HalkhataSettingsModel = require('../models/HalkhataSettingsModel');
const OpeningDueModel = require('../models/OpeningDueModel');
const invitationService = require('../sms/invitationService');
const TenantContext = require('../utils/tenantContext');
const { loadEntitlements } = require('../middleware/entitlements');

/** One handler: resolve the active business, run `work`, answer in the usual shape. */
const handle = (failure, work, { status = 200, write = true } = {}) => async (req, res) => {
  try {
    const scope = await TenantContext.resolveScope(req, { requireWrite: write });
    const data = await work(req, scope, req.user?.id || null);
    return res.status(status).json({ success: true, data });
  } catch (error) {
    return TenantContext.sendError(res, error, failure);
  }
};
const read = { write: false };

/** Halkhata events, invitations, settings and earlier dues: /finance/halkhata/... */
module.exports = {
  listEvents: handle('হালখাতার তালিকা লোড করতে ব্যর্থ', (req, scope) => HalkhataEventModel.list(scope, { status: req.query.status }), read),
  getEvent: handle('হালখাতা লোড করতে ব্যর্থ', (req, scope) => invitationService.describe(scope, req.params.eventUuid), read),
  createEvent: handle('হালখাতা তৈরি করতে ব্যর্থ', (req, scope, userId) => HalkhataEventModel.create(scope, req.body || {}, userId), { status: 201 }),
  updateEvent: handle('হালখাতা বদলাতে ব্যর্থ', (req, scope) => HalkhataEventModel.update(scope, req.params.eventUuid, req.body || {})),
  invite: handle('আমন্ত্রণ করতে ব্যর্থ', (req, scope, userId) => HalkhataEventModel.invite(scope, req.params.eventUuid, req.body || {}, userId), { status: 201 }),
  sendInvitations: handle('আমন্ত্রণের এসএমএস পাঠাতে ব্যর্থ', async (req, scope, userId) => invitationService.send(
    scope, await loadEntitlements(req), req.params.eventUuid, req.body || {}, userId,
  )),
  attend: handle('উপস্থিতি সংরক্ষণ করতে ব্যর্থ', (req, scope, userId) => HalkhataEventModel.attend(scope, req.params.invitationUuid, req.body || {}, userId)),
  getSettings: handle('হালখাতা সেটিংস লোড করতে ব্যর্থ', (req, scope) => HalkhataSettingsModel.get(scope), read),
  saveSettings: handle('হালখাতা সেটিংস সংরক্ষণ করতে ব্যর্থ', (req, scope, userId) => HalkhataSettingsModel.save(scope, req.body || {}, userId)),
  openingDues: handle('আগের বাকির তালিকা লোড করতে ব্যর্থ', (req, scope) => OpeningDueModel.status(scope), read),
  postOpeningDues: handle('আগের বাকি হিসাবে তুলতে ব্যর্থ', (req, scope, userId) => OpeningDueModel.post(scope, req.body || {}, userId)),
};

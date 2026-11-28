const reminderService = require('../sms/reminderService');
const SmsModel = require('../models/SmsModel');
const TenantContext = require('../utils/tenantContext');
const { loadEntitlements } = require('../middleware/entitlements');

/** SMS due reminders: /finance/halkhata/reminders (plan features `khata` and `sms`). */
class SmsController {
  async preview(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await reminderService.preview(scope, await loadEntitlements(req), { template: req.query.template || undefined });
      return res.json({ success: true, data });
    } catch (error) {
      return TenantContext.sendError(res, error, 'তাগাদার তালিকা লোড করতে ব্যর্থ');
    }
  }

  async send(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await reminderService.send(scope, await loadEntitlements(req), req.body || {}, req.user?.id || null);
      return res.json({ success: true, data });
    } catch (error) {
      return TenantContext.sendError(res, error, 'এসএমএস পাঠাতে ব্যর্থ');
    }
  }

  async log(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await SmsModel.list(scope, { limit: req.query.limit });
      return res.json({ success: true, data });
    } catch (error) {
      return TenantContext.sendError(res, error, 'এসএমএস তালিকা লোড করতে ব্যর্থ');
    }
  }
}

module.exports = new SmsController();

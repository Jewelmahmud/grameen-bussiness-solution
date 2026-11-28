const PosSessionModel = require('../models/PosSessionModel');
const TenantContext = require('../utils/tenantContext');

class PosSessionController {
  async current(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await PosSessionModel.getCurrentSession(scope, req.user?.id);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'শিফট তথ্য লোড করতে ব্যর্থ'); }
  }

  async list(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await PosSessionModel.listSessions(scope, {
        status: req.query.status,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'শিফট তালিকা লোড করতে ব্যর্থ'); }
  }

  async open(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PosSessionModel.openSession(scope, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'পিওএস শিফট চালু হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'শিফট চালু করতে ব্যর্থ'); }
  }

  async zReport(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await PosSessionModel.getZReport(scope, req.params.sessionUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'Z-রিপোর্ট লোড করতে ব্যর্থ'); }
  }

  async close(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PosSessionModel.closeSession(scope, req.params.sessionUuid, req.body);
      return res.json({ success: true, data, message: 'পিওএস শিফট বন্ধ হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'শিফট বন্ধ করতে ব্যর্থ'); }
  }
}

module.exports = new PosSessionController();

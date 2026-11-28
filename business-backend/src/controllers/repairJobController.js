const RepairJobModel = require('../models/RepairJobModel');
const TenantContext = require('../utils/tenantContext');

class RepairJobController {
  async list(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await RepairJobModel.listJobs(scope, {
        status: req.query.status,
        search: req.query.search,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'রিপেয়ার জব তালিকা লোড করতে ব্যর্থ'); }
  }

  async get(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await RepairJobModel.getJob(scope, req.params.jobUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'জব কার্ড লোড করতে ব্যর্থ'); }
  }

  async create(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await RepairJobModel.createJob(scope, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'রিপেয়ার জব কার্ড তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'রিপেয়ার জব কার্ড তৈরি করতে ব্যর্থ'); }
  }

  async update(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await RepairJobModel.updateJob(scope, req.params.jobUuid, req.body);
      return res.json({ success: true, data, message: 'জব কার্ড হালনাগাদ হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'জব কার্ড হালনাগাদ করতে ব্যর্থ'); }
  }
}

module.exports = new RepairJobController();

const BranchModel = require('../models/BranchModel');
const TenantContext = require('../utils/tenantContext');

/** /api/v1/branches - branches of the active business (X-Business-Id, else the primary business) */
class BranchController {
  async list(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const items = await BranchModel.list(scope);
      return res.json({ success: true, data: { items } });
    } catch (e) { return TenantContext.sendError(res, e, 'শাখার তালিকা লোড করতে ব্যর্থ'); }
  }

  async create(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await BranchModel.create(scope, req.body);
      return res.status(201).json({ success: true, data, message: 'শাখা তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'শাখা তৈরি করতে ব্যর্থ'); }
  }

  async update(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await BranchModel.update(scope, req.params.branchUuid, req.body);
      return res.json({ success: true, data, message: 'শাখা আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'শাখা আপডেট করতে ব্যর্থ'); }
  }
}

module.exports = new BranchController();

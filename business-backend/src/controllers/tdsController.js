const TenantContext = require('../utils/tenantContext');
const TdsModel = require('../models/TdsModel');

class TdsController {
  async list(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await TdsModel.list(scope, {
        status: req.query.status,
        startDate: req.query.start_date,
        endDate: req.query.end_date,
      });
      return res.json({ success: true, data });
    } catch (e) {
      return TenantContext.sendError(res, e, 'TDS তালিকা লোড করতে ব্যর্থ');
    }
  }

  async create(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await TdsModel.create(scope, req.body || {}, req.user?.id);
      return res.status(201).json({ success: true, data });
    } catch (e) {
      return TenantContext.sendError(res, e, 'TDS সংরক্ষণ করতে ব্যর্থ');
    }
  }

  async markDeposited(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await TdsModel.markDeposited(scope, req.params.tdsUuid, {
        challanNumber: req.body?.challan_number,
        depositedDate: req.body?.deposited_date,
      });
      return res.json({ success: true, data });
    } catch (e) {
      return TenantContext.sendError(res, e, 'TDS জমা আপডেট করতে ব্যর্থ');
    }
  }
}

module.exports = new TdsController();

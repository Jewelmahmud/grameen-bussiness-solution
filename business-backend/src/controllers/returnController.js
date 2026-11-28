const ReturnModel = require('../models/ReturnModel');
const TenantContext = require('../utils/tenantContext');

/** /api/v1/sales/returns - customer returns of a sale */
class ReturnController {
  async list(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      if (!TenantContext.canRead(req.user)) return res.status(403).json({ success: false, message: 'অনুমতি নেই' });
      const data = await ReturnModel.list({ ...scope, limit: req.query.limit, offset: req.query.offset });
      return res.json({ success: true, data });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ফেরত তালিকা লোড করতে ব্যর্থ');
    }
  }

  async create(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const body = req.body || {};
      const data = await ReturnModel.create({
        ...scope,
        userId: req.user.id,
        orderUuid: body.order_uuid || body.orderUuid,
        items: body.items,
        reason: body.reason || null,
        notes: body.notes || null,
      });
      return res.status(201).json({ success: true, data, message: 'ফেরত অনুরোধ তৈরি হয়েছে' });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ফেরত তৈরি করতে ব্যর্থ');
    }
  }

  async approve(req, res) {
    return ReturnController.decide(req, res, 'approve', 'ফেরত অনুমোদিত হয়েছে, স্টক আপডেট হয়েছে');
  }

  async reject(req, res) {
    return ReturnController.decide(req, res, 'reject', 'ফেরত বাতিল হয়েছে');
  }

  static async decide(req, res, action, message) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await ReturnModel[action]({ ...scope, returnUuid: req.params.returnUuid, userId: req.user.id });
      return res.json({ success: true, data, message });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ফেরত আপডেট করতে ব্যর্থ');
    }
  }
}

module.exports = new ReturnController();

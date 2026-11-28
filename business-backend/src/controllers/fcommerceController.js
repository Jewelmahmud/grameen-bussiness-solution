const TenantContext = require('../utils/tenantContext');
const FcommerceModel = require('../models/FcommerceModel');

class FcommerceController {
  async listOrders(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      return res.json({ success: true, data: await FcommerceModel.listOrders(scope, { status: req.query.status, channel: req.query.channel }) });
    } catch (e) { return TenantContext.sendError(res, e, 'অনলাইন অর্ডার লোড ব্যর্থ'); }
  }

  async createOrder(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.status(201).json({ success: true, data: await FcommerceModel.createOrder(scope, req.body || {}, req.user?.id) });
    } catch (e) { return TenantContext.sendError(res, e, 'অনলাইন অর্ডার তৈরি ব্যর্থ'); }
  }

  async updateStatus(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.json({ success: true, data: await FcommerceModel.updateStatus(scope, req.params.orderUuid, req.body || {}) });
    } catch (e) { return TenantContext.sendError(res, e, 'স্ট্যাটাস আপডেট ব্যর্থ'); }
  }

  async assignCourier(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.json({
        success: true,
        data: await FcommerceModel.assignCourier(scope, req.params.orderUuid, {
          courierName: req.body?.courier_name,
          trackingCode: req.body?.tracking_code,
        }),
      });
    } catch (e) { return TenantContext.sendError(res, e, 'কুরিয়ার অ্যাসাইন ব্যর্থ'); }
  }
}

module.exports = new FcommerceController();

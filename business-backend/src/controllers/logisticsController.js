const LogisticsModel = require('../models/LogisticsModel');
const TenantContext = require('../utils/tenantContext');

class LogisticsController {

  async listCourierConfigs(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const data = await LogisticsModel.listCourierConfigs(tenantUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'কুরিয়ার কনফিগারেশন লোড করতে ব্যর্থ'); }
  }

  async saveCourierConfig(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const courier = req.params.courier || req.body.courier;
      const data = await LogisticsModel.saveCourierConfig(tenantUuid, courier, req.body.config);
      return res.json({ success: true, data, message: `${courier} কুরিয়ার কনফিগার করা হয়েছে` });
    } catch (e) { return TenantContext.sendError(res, e, 'কুরিয়ার কনফিগার করতে ব্যর্থ'); }
  }

  async listDeliveryOrders(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const data = await LogisticsModel.listDeliveryOrders(tenantUuid, {
        courier:   req.query.courier,
        status:    req.query.status,
        orderUuid: req.query.order_uuid,
        limit:     Number(req.query.limit) || 50,
        offset:    Number(req.query.offset) || 0,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ডেলিভারি অর্ডার লোড করতে ব্যর্থ'); }
  }

  async getDeliveryOrder(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const data = await LogisticsModel.getDeliveryOrder(tenantUuid, req.params.deliveryUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ডেলিভারি অর্ডার লোড করতে ব্যর্থ'); }
  }

  async createDeliveryOrder(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await LogisticsModel.createDeliveryOrder(tenantUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'ডেলিভারি অর্ডার তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ডেলিভারি অর্ডার তৈরি করতে ব্যর্থ'); }
  }

  async shipOrder(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await LogisticsModel.shipOrder(tenantUuid, req.params.deliveryUuid, req.user?.id);
      return res.json({ success: true, data, message: 'অর্ডার কুরিয়ারে পাঠানো হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'কুরিয়ারে পাঠাতে ব্যর্থ'); }
  }

  async trackOrder(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const data = await LogisticsModel.trackOrder(tenantUuid, req.params.deliveryUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ট্র্যাকিং তথ্য লোড করতে ব্যর্থ'); }
  }
}

module.exports = new LogisticsController();

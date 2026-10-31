const PurchasingModel = require('../models/PurchasingModel');
const TenantContext = require('../utils/tenantContext');

class PurchasingController {

  // ── Suppliers ────────────────────────────────────────────────────

  async listSuppliers(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const [items, total] = await Promise.all([
        PurchasingModel.listSuppliers(tenantUuid, req.query),
        PurchasingModel.countSuppliers(tenantUuid, req.query),
      ]);
      res.json({ success: true, data: { items, total } });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার তালিকা লোড ব্যর্থ') }
  }

  async getSupplier(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await PurchasingModel.getSupplier(tenantUuid, req.params.supplierUuid);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার লোড ব্যর্থ') }
  }

  async createSupplier(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: true });
      const data = await PurchasingModel.createSupplier(tenantUuid, req.body);
      res.status(201).json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার তৈরি ব্যর্থ') }
  }

  async updateSupplier(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: true });
      const data = await PurchasingModel.updateSupplier(tenantUuid, req.params.supplierUuid, req.body);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার আপডেট ব্যর্থ') }
  }

  async deleteSupplier(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: true });
      await PurchasingModel.deleteSupplier(tenantUuid, req.params.supplierUuid);
      res.json({ success: true, data: null });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার মুছে ফেলা ব্যর্থ') }
  }

  // ── Purchase Orders ──────────────────────────────────────────────

  async listPurchaseOrders(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await PurchasingModel.listPurchaseOrders(tenantUuid, req.query);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় আদেশ তালিকা লোড ব্যর্থ') }
  }

  async getPurchaseOrder(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await PurchasingModel.getPurchaseOrder(tenantUuid, req.params.poUuid);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় আদেশ লোড ব্যর্থ') }
  }

  async createPurchaseOrder(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: true });
      const data = await PurchasingModel.createPurchaseOrder(tenantUuid, req.body, req.user?.uuid);
      res.status(201).json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় আদেশ তৈরি ব্যর্থ') }
  }

  async updatePurchaseOrderStatus(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: true });
      const data = await PurchasingModel.updatePurchaseOrderStatus(tenantUuid, req.params.poUuid, req.body.status);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় আদেশ স্ট্যাটাস আপডেট ব্যর্থ') }
  }

  async receiveGoods(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: true });
      const data = await PurchasingModel.receiveGoods(tenantUuid, req.params.poUuid, req.body.items, req.user?.uuid);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'পণ্য গ্রহণ ব্যর্থ') }
  }

  // ── Purchase Returns ─────────────────────────────────────────────

  async listPurchaseReturns(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await PurchasingModel.listPurchaseReturns(tenantUuid, req.query);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় ফেরত তালিকা লোড ব্যর্থ') }
  }

  async createPurchaseReturn(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: true });
      const data = await PurchasingModel.createPurchaseReturn(tenantUuid, req.body, req.user?.uuid);
      res.status(201).json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় ফেরত তৈরি ব্যর্থ') }
  }
}

module.exports = new PurchasingController();

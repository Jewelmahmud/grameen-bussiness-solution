const PurchasingModel = require('../models/PurchasingModel');
const SupplierAdvanceModel = require('../models/SupplierAdvanceModel');
const PurchaseRequisitionModel = require('../models/PurchaseRequisitionModel');
const GoodsReceiptModel = require('../models/GoodsReceiptModel');
const TenantContext = require('../utils/tenantContext');
const { staffOptions } = require('../approvals/queueRules');

class PurchasingController {

  // ── Suppliers ────────────────────────────────────────────────────

  async listSuppliers(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const [items, total] = await Promise.all([
        PurchasingModel.listSuppliers(scope, req.query),
        PurchasingModel.countSuppliers(scope, req.query),
      ]);
      res.json({ success: true, data: { items, total } });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার তালিকা লোড ব্যর্থ') }
  }

  async listSupplierBalances(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchasingModel.listSupplierBalances(scope, {
        asOfDate: req.query.as_of_date,
      });
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার দেনার হিসাব লোড ব্যর্থ') }
  }

  async getSupplierStatement(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchasingModel.getSupplierStatement(scope, req.params.supplierUuid, {
        start: req.query.start_date,
        end: req.query.end_date,
      });
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার বিবরণী লোড ব্যর্থ') }
  }

  async getSupplier(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchasingModel.getSupplier(scope, req.params.supplierUuid);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার লোড ব্যর্থ') }
  }

  async createSupplier(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await PurchasingModel.createSupplier(scope, req.body);
      res.status(201).json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার তৈরি ব্যর্থ') }
  }

  async updateSupplier(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await PurchasingModel.updateSupplier(scope, req.params.supplierUuid, req.body);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার আপডেট ব্যর্থ') }
  }

  async deleteSupplier(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      await PurchasingModel.deleteSupplier(scope, req.params.supplierUuid);
      res.json({ success: true, data: null });
    } catch (e) { TenantContext.sendError(res, e, 'সাপ্লায়ার মুছে ফেলা ব্যর্থ') }
  }

  // ── Purchase Orders ──────────────────────────────────────────────

  async listPurchaseOrders(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchasingModel.listPurchaseOrders(scope, req.query);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় আদেশ তালিকা লোড ব্যর্থ') }
  }

  async getPurchaseOrder(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchasingModel.getPurchaseOrder(scope, req.params.poUuid);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় আদেশ লোড ব্যর্থ') }
  }

  async createPurchaseOrder(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await PurchasingModel.createPurchaseOrder(scope, req.body, req.user?.id, ...staffOptions(req));
      res.status(201).json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় আদেশ তৈরি ব্যর্থ') }
  }

  async updatePurchaseOrder(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await PurchasingModel.updatePurchaseOrder(scope, req.params.poUuid, req.body, req.user?.id, ...staffOptions(req));
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় আদেশ বদলাতে ব্যর্থ') }
  }

  async updatePurchaseOrderStatus(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await PurchasingModel.updatePurchaseOrderStatus(scope, req.params.poUuid, req.body.status);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় আদেশ স্ট্যাটাস আপডেট ব্যর্থ') }
  }

  async receiveGoods(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await PurchasingModel.receiveGoods(scope, req.params.poUuid, req.body.items, req.user?.id, req.body);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'পণ্য গ্রহণ ব্যর্থ') }
  }

  async payPurchaseOrder(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await PurchasingModel.payPurchaseOrder(scope, req.params.poUuid, req.body, req.user?.id, ...staffOptions(req));
      res.status(201).json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'পেমেন্ট ব্যর্থ') }
  }

  // ── Requisitions ─────────────────────────────────────────────────

  async listRequisitions(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchaseRequisitionModel.list(scope, req.query);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'চাহিদাপত্রের তালিকা লোড ব্যর্থ') }
  }

  async getRequisition(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchaseRequisitionModel.get(scope, req.params.requisitionUuid);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'চাহিদাপত্র লোড ব্যর্থ') }
  }

  async createRequisition(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await PurchaseRequisitionModel.create(scope, req.body, req.user?.id);
      res.status(201).json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'চাহিদাপত্র তৈরি ব্যর্থ') }
  }

  async decideRequisition(req, res, status) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await PurchaseRequisitionModel.decide(scope, req.params.requisitionUuid, status, req.body || {}, req.user?.id);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'চাহিদাপত্রে সিদ্ধান্ত সংরক্ষণ ব্যর্থ') }
  }

  async convertRequisition(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await PurchaseRequisitionModel.convert(
        scope, req.params.requisitionUuid, req.body || {}, req.user?.id, ...staffOptions(req),
      );
      res.status(201).json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'চাহিদাপত্র থেকে ক্রয় আদেশ তৈরি ব্যর্থ') }
  }

  // ── Goods received notes ─────────────────────────────────────────

  async listGoodsReceipts(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await GoodsReceiptModel.list(scope, req.query);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'পণ্য গ্রহণ রশিদের তালিকা লোড ব্যর্থ') }
  }

  async getGoodsReceipt(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await GoodsReceiptModel.get(scope, req.params.grnUuid);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'পণ্য গ্রহণ রশিদ লোড ব্যর্থ') }
  }

  async createSupplierAdvance(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await SupplierAdvanceModel.create(scope, req.params.supplierUuid, req.body, req.user?.id, ...staffOptions(req));
      res.status(201).json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'অগ্রিম সংরক্ষণ ব্যর্থ') }
  }

  async getSupplierAdvances(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await SupplierAdvanceModel.summary(scope, req.params.supplierUuid);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'অগ্রিমের হিসাব লোড ব্যর্থ') }
  }

  async applyAdvance(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await SupplierAdvanceModel.apply(scope, req.params.poUuid, req.body, req.user?.id);
      res.json({ success: true, data, message: 'অগ্রিম সমন্বয় হয়েছে' });
    } catch (e) { TenantContext.sendError(res, e, 'অগ্রিম সমন্বয় ব্যর্থ') }
  }

  async listOrderPayments(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchasingModel.listOrderPayments(scope, req.params.poUuid);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'পেমেন্ট তালিকা লোড ব্যর্থ') }
  }

  // ── Purchase Returns ─────────────────────────────────────────────

  async listPurchaseReturns(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchasingModel.listPurchaseReturns(scope, req.query);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় ফেরত তালিকা লোড ব্যর্থ') }
  }

  async createPurchaseReturn(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const data = await PurchasingModel.createPurchaseReturn(scope, req.body, req.user?.id);
      res.status(201).json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ক্রয় ফেরত তৈরি ব্যর্থ') }
  }
}

module.exports = new PurchasingController();

const TenantContext = require('../utils/tenantContext');
const PurchaseExtraModel = require('../models/PurchaseExtraModel');
const SupplierBillModel = require('../models/SupplierBillModel');

class PurchaseExtraController {
  async listDebitNotes(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await PurchaseExtraModel.listDebitNotes(scope, { supplierUuid: req.query.supplier_uuid });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ডেবিট নোট তালিকা লোড করতে ব্যর্থ'); }
  }

  async createDebitNote(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchaseExtraModel.createDebitNote(scope, req.body || {}, req.user?.id);
      return res.status(201).json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ডেবিট নোট তৈরি করতে ব্যর্থ'); }
  }

  async cancelDebitNote(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchaseExtraModel.cancelDebitNote(scope, req.params.debitNoteUuid, req.user?.id);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ডেবিট নোট বাতিল করতে ব্যর্থ'); }
  }

  async listBills(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      return res.json({ success: true, data: await SupplierBillModel.list(scope, req.query) });
    } catch (e) { return TenantContext.sendError(res, e, 'বিলের তালিকা লোড করতে ব্যর্থ'); }
  }

  async createBill(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await SupplierBillModel.create(scope, req.body || {}, req.user?.id);
      return res.status(201).json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'বিল সংরক্ষণ করতে ব্যর্থ'); }
  }

  async cancelBill(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.json({ success: true, data: await SupplierBillModel.cancel(scope, req.params.billUuid) });
    } catch (e) { return TenantContext.sendError(res, e, 'বিল বাতিল করতে ব্যর্থ'); }
  }

  async listLandedCosts(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await PurchaseExtraModel.listLandedCosts(scope, req.params.poUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ল্যান্ডেড কস্ট লোড করতে ব্যর্থ'); }
  }

  async addLandedCost(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PurchaseExtraModel.addLandedCost(scope, req.params.poUuid, req.body || {}, req.user?.id);
      return res.status(201).json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ল্যান্ডেড কস্ট যোগ করতে ব্যর্থ'); }
  }

  async getProductPriceHistory(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await PurchaseExtraModel.getProductPriceHistory(scope, req.params.productUuid, { limit: req.query.limit });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ক্রয়মূল্যের ইতিহাস লোড করতে ব্যর্থ'); }
  }
}

module.exports = new PurchaseExtraController();

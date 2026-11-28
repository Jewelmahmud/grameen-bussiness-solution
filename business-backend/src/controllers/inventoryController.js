const InventoryModel = require('../models/InventoryModel');
const BatchExpiryModel = require('../models/BatchExpiryModel');
const TenantContext = require('../utils/tenantContext');
const { staffOptions } = require('../approvals/queueRules');

class InventoryController {
  // ─── Warehouses ─────────────────────────────────────────────────────────────

  async listWarehouses(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const isActive = req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined;
      const warehouses = await InventoryModel.listWarehouses(tenantUuid, { isActive });
      return res.json({ success: true, data: warehouses });
    } catch (e) { return TenantContext.sendError(res, e, 'গুদাম তালিকা লোড করতে ব্যর্থ'); }
  }

  async getWarehouse(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const warehouse = await InventoryModel.getWarehouse(tenantUuid, req.params.warehouseUuid);
      if (!warehouse) return res.status(404).json({ success: false, message: 'গুদাম পাওয়া যায়নি' });
      return res.json({ success: true, data: warehouse });
    } catch (e) { return TenantContext.sendError(res, e, 'গুদাম লোড করতে ব্যর্থ'); }
  }

  async createWarehouse(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const warehouse = await InventoryModel.createWarehouse(tenantUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data: warehouse, message: 'গুদাম তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'গুদাম তৈরি করতে ব্যর্থ'); }
  }

  async updateWarehouse(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const warehouse = await InventoryModel.updateWarehouse(tenantUuid, req.params.warehouseUuid, req.body);
      if (!warehouse) return res.status(404).json({ success: false, message: 'গুদাম পাওয়া যায়নি' });
      return res.json({ success: true, data: warehouse, message: 'গুদাম আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'গুদাম আপডেট করতে ব্যর্থ'); }
  }

  async deleteWarehouse(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      await InventoryModel.deleteWarehouse(tenantUuid, req.params.warehouseUuid);
      return res.json({ success: true, message: 'গুদাম মুছে ফেলা হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'গুদাম মুছতে ব্যর্থ'); }
  }

  // ─── Stock ───────────────────────────────────────────────────────────────────

  async listStock(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const stock = await InventoryModel.getStockList(scope, {
        warehouseUuid: req.query.warehouse_uuid,
        productUuid: req.query.product_uuid,
        showLowStock: req.query.low_stock === 'true',
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data: stock });
    } catch (e) { return TenantContext.sendError(res, e, 'স্টক তালিকা লোড করতে ব্যর্থ'); }
  }

  async getProductStock(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const stock = await InventoryModel.getStockItem(tenantUuid, req.params.productUuid, req.query.warehouse_uuid);
      return res.json({ success: true, data: stock });
    } catch (e) { return TenantContext.sendError(res, e, 'স্টক লোড করতে ব্যর্থ'); }
  }

  // ─── Movements ───────────────────────────────────────────────────────────────

  async listMovements(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const movements = await InventoryModel.listMovements(tenantUuid, {
        warehouseUuid: req.query.warehouse_uuid,
        productUuid: req.query.product_uuid,
        movementType: req.query.movement_type,
        startDate: req.query.start_date,
        endDate: req.query.end_date,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data: movements });
    } catch (e) { return TenantContext.sendError(res, e, 'মুভমেন্ট তালিকা লোড করতে ব্যর্থ'); }
  }

  // ─── Adjustments ─────────────────────────────────────────────────────────────

  async listAdjustments(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const adjustments = await InventoryModel.listAdjustments(tenantUuid, {
        warehouseUuid: req.query.warehouse_uuid,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data: adjustments });
    } catch (e) { return TenantContext.sendError(res, e, 'সমন্বয় তালিকা লোড করতে ব্যর্থ'); }
  }

  async getAdjustment(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const adjustment = await InventoryModel.getAdjustment(tenantUuid, req.params.adjustmentUuid);
      if (!adjustment) return res.status(404).json({ success: false, message: 'সমন্বয় পাওয়া যায়নি' });
      return res.json({ success: true, data: adjustment });
    } catch (e) { return TenantContext.sendError(res, e, 'সমন্বয় লোড করতে ব্যর্থ'); }
  }

  async createAdjustment(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const adjustment = await InventoryModel.createAdjustment(tenantUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data: adjustment, message: 'স্টক সমন্বয় তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'স্টক সমন্বয় তৈরি করতে ব্যর্থ'); }
  }

  async applyAdjustment(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const result = await InventoryModel.applyAdjustment(
        tenantUuid, req.params.adjustmentUuid, req.user?.id, ...staffOptions(req),
      );
      if (result?.queued) {
        return res.status(202).json({ success: true, data: result, message: 'সমন্বয়টি অনুমোদনের জন্য পাঠানো হয়েছে' });
      }
      return res.json({ success: true, data: result, message: 'স্টক সমন্বয় প্রয়োগ হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'স্টক সমন্বয় প্রয়োগ করতে ব্যর্থ'); }
  }

  // ─── Stock Transfers (inventory_warehouse pack) ────────────────────────────

  async listTransfers(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await InventoryModel.listTransfers(scope, {
        warehouseUuid: req.query.warehouse_uuid,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'স্টক ট্রান্সফার তালিকা লোড করতে ব্যর্থ'); }
  }

  async createTransfer(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await InventoryModel.createTransfer(scope, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'স্টক ট্রান্সফার সম্পন্ন হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'স্টক ট্রান্সফার করতে ব্যর্থ'); }
  }

  // ─── Alerts, Dead Stock & Valuation ────────────────────────────────────────

  async listLowStockAlerts(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await InventoryModel.listLowStockAlerts(scope, {
        warehouseUuid: req.query.warehouse_uuid,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'কম স্টক সতর্কতা লোড করতে ব্যর্থ'); }
  }

  async getDeadStockReport(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await InventoryModel.getDeadStockReport(scope, {
        days: req.query.days,
        warehouseUuid: req.query.warehouse_uuid,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'অচল স্টক রিপোর্ট লোড করতে ব্যর্থ'); }
  }

  async getWeightedValuation(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await InventoryModel.getWeightedValuation(scope, {
        warehouseUuid: req.query.warehouse_uuid,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'স্টক মূল্যায়ন লোড করতে ব্যর্থ'); }
  }

  // ─── Batch & Expiry (batch_serial_expiry pack) ─────────────────────────────

  async listBatches(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await BatchExpiryModel.listBatches(scope, {
        status: req.query.status,
        days: req.query.days,
        search: req.query.search,
        warehouseUuid: req.query.warehouse_uuid,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ব্যাচ তালিকা লোড করতে ব্যর্থ'); }
  }

  async addBatch(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await BatchExpiryModel.addBatch(scope, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'নতুন ব্যাচ যোগ হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ব্যাচ যোগ করতে ব্যর্থ'); }
  }

  async updateBatch(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await BatchExpiryModel.updateBatch(scope, req.params.productUuid, req.params.batchId, req.body);
      return res.json({ success: true, data, message: 'ব্যাচ আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ব্যাচ আপডেট করতে ব্যর্থ'); }
  }

  async writeOffBatch(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await BatchExpiryModel.writeOffBatch(scope, req.params.productUuid, req.params.batchId, req.body, req.user?.id);
      return res.json({ success: true, data, message: 'মেয়াদোত্তীর্ণ ব্যাচ বাতিল করা হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ব্যাচ বাতিল করতে ব্যর্থ'); }
  }
}

module.exports = new InventoryController();

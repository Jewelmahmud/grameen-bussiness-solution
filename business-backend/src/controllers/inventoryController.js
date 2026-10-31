const InventoryModel = require('../models/InventoryModel');
const TenantContext = require('../utils/tenantContext');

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
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const stock = await InventoryModel.getStockList(tenantUuid, {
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
      const result = await InventoryModel.applyAdjustment(tenantUuid, req.params.adjustmentUuid, req.user?.id);
      return res.json({ success: true, data: result, message: 'স্টক সমন্বয় প্রয়োগ হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'স্টক সমন্বয় প্রয়োগ করতে ব্যর্থ'); }
  }
}

module.exports = new InventoryController();

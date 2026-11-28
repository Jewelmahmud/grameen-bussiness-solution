const TenantContext = require('../utils/tenantContext');
const RestaurantModel = require('../models/RestaurantModel');

class RestaurantController {
  async listTables(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      return res.json({ success: true, data: await RestaurantModel.listTables(scope) });
    } catch (e) { return TenantContext.sendError(res, e, 'টেবিল তালিকা লোড ব্যর্থ'); }
  }

  async createTable(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.status(201).json({ success: true, data: await RestaurantModel.createTable(scope, req.body || {}) });
    } catch (e) { return TenantContext.sendError(res, e, 'টেবিল তৈরি ব্যর্থ'); }
  }

  async updateTable(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.json({ success: true, data: await RestaurantModel.updateTable(scope, req.params.tableUuid, req.body || {}) });
    } catch (e) { return TenantContext.sendError(res, e, 'টেবিল আপডেট ব্যর্থ'); }
  }

  async listKots(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      return res.json({ success: true, data: await RestaurantModel.listKots(scope, { status: req.query.status }) });
    } catch (e) { return TenantContext.sendError(res, e, 'KOT তালিকা লোড ব্যর্থ'); }
  }

  async createKot(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.status(201).json({ success: true, data: await RestaurantModel.createKot(scope, req.body || {}, req.user?.id) });
    } catch (e) { return TenantContext.sendError(res, e, 'KOT তৈরি ব্যর্থ'); }
  }

  async updateKotStatus(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.json({ success: true, data: await RestaurantModel.updateKotStatus(scope, req.params.kotUuid, req.body || {}, req.user?.id) });
    } catch (e) { return TenantContext.sendError(res, e, 'KOT স্ট্যাটাস আপডেট ব্যর্থ'); }
  }

  async listRecipes(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      return res.json({ success: true, data: await RestaurantModel.listRecipes(scope) });
    } catch (e) { return TenantContext.sendError(res, e, 'রেসিপি তালিকা লোড ব্যর্থ'); }
  }

  async upsertRecipe(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.status(201).json({ success: true, data: await RestaurantModel.upsertRecipe(scope, req.body || {}) });
    } catch (e) { return TenantContext.sendError(res, e, 'রেসিপি সংরক্ষণ ব্যর্থ'); }
  }

  async listWastage(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      return res.json({ success: true, data: await RestaurantModel.listWastage(scope) });
    } catch (e) { return TenantContext.sendError(res, e, 'অপচয় তালিকা লোড ব্যর্থ'); }
  }

  async logWastage(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.status(201).json({ success: true, data: await RestaurantModel.logWastage(scope, req.body || {}, req.user?.id) });
    } catch (e) { return TenantContext.sendError(res, e, 'অপচয় সংরক্ষণ ব্যর্থ'); }
  }
}

module.exports = new RestaurantController();

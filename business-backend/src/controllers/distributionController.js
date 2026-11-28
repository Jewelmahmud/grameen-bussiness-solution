const TenantContext = require('../utils/tenantContext');
const DistributionModel = require('../models/DistributionModel');

class DistributionController {
  async listTerritories(req, res) {
    try { return res.json({ success: true, data: await DistributionModel.listTerritories(await TenantContext.resolveScope(req, { requireWrite: false })) }); }
    catch (e) { return TenantContext.sendError(res, e, 'টেরিটরি লোড ব্যর্থ'); }
  }

  async createTerritory(req, res) {
    try { return res.status(201).json({ success: true, data: await DistributionModel.createTerritory(await TenantContext.resolveScope(req), req.body || {}) }); }
    catch (e) { return TenantContext.sendError(res, e, 'টেরিটরি তৈরি ব্যর্থ'); }
  }

  async listReps(req, res) {
    try { return res.json({ success: true, data: await DistributionModel.listReps(await TenantContext.resolveScope(req, { requireWrite: false })) }); }
    catch (e) { return TenantContext.sendError(res, e, 'প্রতিনিধি লোড ব্যর্থ'); }
  }

  async createRep(req, res) {
    try { return res.status(201).json({ success: true, data: await DistributionModel.createRep(await TenantContext.resolveScope(req), req.body || {}) }); }
    catch (e) { return TenantContext.sendError(res, e, 'প্রতিনিধি তৈরি ব্যর্থ'); }
  }

  async listDealers(req, res) {
    try { return res.json({ success: true, data: await DistributionModel.listDealers(await TenantContext.resolveScope(req, { requireWrite: false })) }); }
    catch (e) { return TenantContext.sendError(res, e, 'ডিলার তালিকা লোড ব্যর্থ'); }
  }

  async createDealer(req, res) {
    try { return res.status(201).json({ success: true, data: await DistributionModel.createDealer(await TenantContext.resolveScope(req), req.body || {}) }); }
    catch (e) { return TenantContext.sendError(res, e, 'ডিলার তৈরি ব্যর্থ'); }
  }

  async listOrders(req, res) {
    try { return res.json({ success: true, data: await DistributionModel.listOrders(await TenantContext.resolveScope(req, { requireWrite: false })) }); }
    catch (e) { return TenantContext.sendError(res, e, 'ডিলার অর্ডার লোড ব্যর্থ'); }
  }

  async createOrder(req, res) {
    try { return res.status(201).json({ success: true, data: await DistributionModel.createOrder(await TenantContext.resolveScope(req), req.body || {}, req.user?.id) }); }
    catch (e) { return TenantContext.sendError(res, e, 'ডিলার অর্ডার তৈরি ব্যর্থ'); }
  }

  async createCollection(req, res) {
    try { return res.status(201).json({ success: true, data: await DistributionModel.createCollection(await TenantContext.resolveScope(req), req.body || {}, req.user?.id) }); }
    catch (e) { return TenantContext.sendError(res, e, 'ডিলার আদায় সংরক্ষণ ব্যর্থ'); }
  }
}

module.exports = new DistributionController();

const TenantContext = require('../utils/tenantContext');
const RecurringBillingModel = require('../models/RecurringBillingModel');

class RecurringController {
  async listPlans(req, res) {
    try { return res.json({ success: true, data: await RecurringBillingModel.listPlans(await TenantContext.resolveScope(req, { requireWrite: false })) }); }
    catch (e) { return TenantContext.sendError(res, e, 'প্ল্যান লোড ব্যর্থ'); }
  }

  async createPlan(req, res) {
    try { return res.status(201).json({ success: true, data: await RecurringBillingModel.createPlan(await TenantContext.resolveScope(req), req.body || {}) }); }
    catch (e) { return TenantContext.sendError(res, e, 'প্ল্যান তৈরি ব্যর্থ'); }
  }

  async listSubscriptions(req, res) {
    try { return res.json({ success: true, data: await RecurringBillingModel.listSubscriptions(await TenantContext.resolveScope(req, { requireWrite: false })) }); }
    catch (e) { return TenantContext.sendError(res, e, 'সাবস্ক্রিপশন লোড ব্যর্থ'); }
  }

  async createSubscription(req, res) {
    try { return res.status(201).json({ success: true, data: await RecurringBillingModel.createSubscription(await TenantContext.resolveScope(req), req.body || {}, req.user?.id) }); }
    catch (e) { return TenantContext.sendError(res, e, 'সাবস্ক্রিপশন তৈরি ব্যর্থ'); }
  }

  async listInvoices(req, res) {
    try { return res.json({ success: true, data: await RecurringBillingModel.listInvoices(await TenantContext.resolveScope(req, { requireWrite: false })) }); }
    catch (e) { return TenantContext.sendError(res, e, 'ইনভয়েস লোড ব্যর্থ'); }
  }

  async generateInvoice(req, res) {
    try { return res.status(201).json({ success: true, data: await RecurringBillingModel.generateInvoice(await TenantContext.resolveScope(req), req.params.subscriptionUuid) }); }
    catch (e) { return TenantContext.sendError(res, e, 'বিল তৈরি ব্যর্থ'); }
  }

  async markInvoicePaid(req, res) {
    try { return res.json({ success: true, data: await RecurringBillingModel.markInvoicePaid(await TenantContext.resolveScope(req), req.params.invoiceUuid) }); }
    catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট আপডেট ব্যর্থ'); }
  }
}

module.exports = new RecurringController();

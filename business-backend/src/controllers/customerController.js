const CustomerModel = require('../models/CustomerModel');
const TenantContext = require('../utils/tenantContext');

class CustomerController {
  async listCustomers(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const isActive = req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined;
      const [customers, total] = await Promise.all([
        CustomerModel.listCustomers(tenantUuid, {
          search: req.query.search,
          customerType: req.query.customer_type,
          isActive,
          limit: req.query.limit,
          offset: req.query.offset,
        }),
        CustomerModel.countCustomers(tenantUuid, {
          search: req.query.search,
          customerType: req.query.customer_type,
          isActive,
        }),
      ]);
      return res.json({ success: true, data: customers, meta: { total } });
    } catch (e) { return TenantContext.sendError(res, e, 'কাস্টমার তালিকা লোড করতে ব্যর্থ'); }
  }

  async getCustomer(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const customer = await CustomerModel.getCustomer(tenantUuid, req.params.userUuid);
      if (!customer) return res.status(404).json({ success: false, message: 'কাস্টমার পাওয়া যায়নি' });
      return res.json({ success: true, data: customer });
    } catch (e) { return TenantContext.sendError(res, e, 'কাস্টমার লোড করতে ব্যর্থ'); }
  }

  async createCustomer(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const customer = await CustomerModel.createCustomer(tenantUuid, req.body);
      return res.status(201).json({ success: true, data: customer, message: 'কাস্টমার তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'কাস্টমার তৈরি করতে ব্যর্থ'); }
  }

  async updateCustomer(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const customer = await CustomerModel.updateCustomer(tenantUuid, req.params.userUuid, req.body);
      if (!customer) return res.status(404).json({ success: false, message: 'কাস্টমার পাওয়া যায়নি' });
      return res.json({ success: true, data: customer, message: 'কাস্টমার আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'কাস্টমার আপডেট করতে ব্যর্থ'); }
  }

  async getPurchaseHistory(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const history = await CustomerModel.getPurchaseHistory(tenantUuid, req.params.userUuid, {
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data: history });
    } catch (e) { return TenantContext.sendError(res, e, 'ক্রয় ইতিহাস লোড করতে ব্যর্থ'); }
  }

  async getCustomerBalance(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const balance = await CustomerModel.getCustomerBalance(tenantUuid, req.params.userUuid);
      return res.json({ success: true, data: balance });
    } catch (e) { return TenantContext.sendError(res, e, 'ব্যালেন্স লোড করতে ব্যর্থ'); }
  }
}

module.exports = new CustomerController();

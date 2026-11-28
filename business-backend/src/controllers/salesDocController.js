const SalesDocModel = require('../models/SalesDocModel');
const TenantContext = require('../utils/tenantContext');
const Salespeople = require('../sales/salespersons');
const SalesOrderModel = require('../models/SalesOrderModel');

class SalesDocController {
  async listQuotations(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await SalesDocModel.listQuotations(scope, {
        status: req.query.status,
        search: req.query.search,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'কোটেশন তালিকা লোড করতে ব্যর্থ'); }
  }

  async createQuotation(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await SalesDocModel.createQuotation(scope, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'কোটেশন তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'কোটেশন তৈরি করতে ব্যর্থ'); }
  }

  async convertQuotation(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await SalesDocModel.convertQuotation(scope, req.params.orderUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'কোটেশন বিক্রয়ে রূপান্তরিত হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'কোটেশন রূপান্তর করতে ব্যর্থ'); }
  }

  async listOrders(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      return res.json({ success: true, data: await SalesOrderModel.list(scope, req.query) });
    } catch (e) { return TenantContext.sendError(res, e, 'সেলস অর্ডার তালিকা লোড করতে ব্যর্থ'); }
  }

  async getOrder(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      return res.json({ success: true, data: await SalesOrderModel.get(scope, req.params.orderUuid) });
    } catch (e) { return TenantContext.sendError(res, e, 'সেলস অর্ডার লোড করতে ব্যর্থ'); }
  }

  async createOrder(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await SalesOrderModel.create(scope, req.body || {}, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'সেলস অর্ডার তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'সেলস অর্ডার তৈরি করতে ব্যর্থ'); }
  }

  async quotationToOrder(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await SalesOrderModel.fromQuotation(scope, req.params.orderUuid, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'কোটেশন থেকে সেলস অর্ডার তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'কোটেশন থেকে অর্ডার করতে ব্যর্থ'); }
  }

  async deliverOrder(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await SalesOrderModel.deliver(scope, req.params.orderUuid, req.body || {}, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'ডেলিভারি সম্পন্ন হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ডেলিভারি করতে ব্যর্থ'); }
  }

  async cancelOrder(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.json({ success: true, data: await SalesOrderModel.cancel(scope, req.params.orderUuid) });
    } catch (e) { return TenantContext.sendError(res, e, 'অর্ডার বাতিল করতে ব্যর্থ'); }
  }

  async listSalespeople(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      return res.json({ success: true, data: await Salespeople.listSalespeople(scope) });
    } catch (e) { return TenantContext.sendError(res, e, 'বিক্রয়কর্মীর তালিকা লোড করতে ব্যর্থ'); }
  }

  async getDeliveryChallan(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await SalesDocModel.getDeliveryChallan(scope, req.params.orderUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ডেলিভারি চালান লোড করতে ব্যর্থ'); }
  }

  async listProformas(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await SalesDocModel.listProformas(scope, { limit: req.query.limit, offset: req.query.offset });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'প্রোফর্মা ইনভয়েস লোড করতে ব্যর্থ'); }
  }

  async createProforma(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await SalesDocModel.createProforma(scope, req.body, req.user?.id);
      return res.status(201).json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'প্রোফর্মা ইনভয়েস তৈরি করতে ব্যর্থ'); }
  }

  async listDeliveries(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await SalesDocModel.listDeliveries(scope, req.params.orderUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'আংশিক ডেলিভারি তালিকা লোড করতে ব্যর্থ'); }
  }

  async createPartialDelivery(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await SalesDocModel.createPartialDelivery(scope, req.params.orderUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ডেলিভারি চালান তৈরি করতে ব্যর্থ'); }
  }
}

module.exports = new SalesDocController();

const AccountingModel = require('../models/AccountingModel');
const TenantContext = require('../utils/tenantContext');

class AccountingController {
  // ─── Chart of Accounts ────────────────────────────────────────────────────

  async listAccounts(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const isActive = req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined;
      const accounts = await AccountingModel.listAccounts(tenantUuid, {
        type: req.query.type,
        isActive,
        parentUuid: req.query.parent_uuid,
      });
      return res.json({ success: true, data: accounts });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট তালিকা লোড করতে ব্যর্থ'); }
  }

  async getAccount(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const account = await AccountingModel.getAccount(tenantUuid, req.params.accountUuid);
      if (!account) return res.status(404).json({ success: false, message: 'অ্যাকাউন্ট পাওয়া যায়নি' });
      return res.json({ success: true, data: account });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট লোড করতে ব্যর্থ'); }
  }

  async createAccount(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const account = await AccountingModel.createAccount(tenantUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data: account, message: 'অ্যাকাউন্ট তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট তৈরি করতে ব্যর্থ'); }
  }

  async updateAccount(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const account = await AccountingModel.updateAccount(tenantUuid, req.params.accountUuid, req.body);
      if (!account) return res.status(404).json({ success: false, message: 'অ্যাকাউন্ট পাওয়া যায়নি' });
      return res.json({ success: true, data: account, message: 'অ্যাকাউন্ট আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট আপডেট করতে ব্যর্থ'); }
  }

  async deleteAccount(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      await AccountingModel.deleteAccount(tenantUuid, req.params.accountUuid);
      return res.json({ success: true, message: 'অ্যাকাউন্ট মুছে ফেলা হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট মুছতে ব্যর্থ'); }
  }

  // ─── Journal Entries ──────────────────────────────────────────────────────

  async listJournalEntries(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const entries = await AccountingModel.listJournalEntries(tenantUuid, {
        status: req.query.status,
        startDate: req.query.start_date,
        endDate: req.query.end_date,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data: entries });
    } catch (e) { return TenantContext.sendError(res, e, 'জার্নাল এন্ট্রি লোড করতে ব্যর্থ'); }
  }

  async getJournalEntry(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const entry = await AccountingModel.getJournalEntry(tenantUuid, req.params.entryUuid);
      if (!entry) return res.status(404).json({ success: false, message: 'জার্নাল এন্ট্রি পাওয়া যায়নি' });
      return res.json({ success: true, data: entry });
    } catch (e) { return TenantContext.sendError(res, e, 'জার্নাল এন্ট্রি লোড করতে ব্যর্থ'); }
  }

  async createJournalEntry(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const entry = await AccountingModel.createJournalEntry(tenantUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data: entry, message: 'জার্নাল এন্ট্রি তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'জার্নাল এন্ট্রি তৈরি করতে ব্যর্থ'); }
  }

  async postJournalEntry(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const result = await AccountingModel.postJournalEntry(tenantUuid, req.params.entryUuid, req.user?.id);
      return res.json({ success: true, data: result, message: 'জার্নাল এন্ট্রি পোস্ট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'জার্নাল এন্ট্রি পোস্ট করতে ব্যর্থ'); }
  }

  async cancelJournalEntry(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const result = await AccountingModel.cancelJournalEntry(tenantUuid, req.params.entryUuid);
      return res.json({ success: true, data: result, message: 'জার্নাল এন্ট্রি বাতিল হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'জার্নাল এন্ট্রি বাতিল করতে ব্যর্থ'); }
  }

  // ─── Expense Categories ───────────────────────────────────────────────────

  async listExpenseCategories(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const isActive = req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined;
      const cats = await AccountingModel.listExpenseCategories(tenantUuid, { isActive });
      return res.json({ success: true, data: cats });
    } catch (e) { return TenantContext.sendError(res, e, 'খরচের ক্যাটাগরি লোড করতে ব্যর্থ'); }
  }

  async createExpenseCategory(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const cat = await AccountingModel.createExpenseCategory(tenantUuid, req.body);
      return res.status(201).json({ success: true, data: cat, message: 'ক্যাটাগরি তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ক্যাটাগরি তৈরি করতে ব্যর্থ'); }
  }

  async updateExpenseCategory(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const cat = await AccountingModel.updateExpenseCategory(tenantUuid, req.params.categoryUuid, req.body);
      if (!cat) return res.status(404).json({ success: false, message: 'ক্যাটাগরি পাওয়া যায়নি' });
      return res.json({ success: true, data: cat, message: 'ক্যাটাগরি আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ক্যাটাগরি আপডেট করতে ব্যর্থ'); }
  }

  async deleteExpenseCategory(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      await AccountingModel.deleteExpenseCategory(tenantUuid, req.params.categoryUuid);
      return res.json({ success: true, message: 'ক্যাটাগরি মুছে ফেলা হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ক্যাটাগরি মুছতে ব্যর্থ'); }
  }

  // ─── Expenses ─────────────────────────────────────────────────────────────

  async listExpenses(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const expenses = await AccountingModel.listExpenses(tenantUuid, {
        categoryUuid: req.query.category_uuid,
        startDate: req.query.start_date,
        endDate: req.query.end_date,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data: expenses });
    } catch (e) { return TenantContext.sendError(res, e, 'খরচ তালিকা লোড করতে ব্যর্থ'); }
  }

  async getExpense(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const expense = await AccountingModel.getExpense(tenantUuid, req.params.expenseUuid);
      if (!expense) return res.status(404).json({ success: false, message: 'খরচ পাওয়া যায়নি' });
      return res.json({ success: true, data: expense });
    } catch (e) { return TenantContext.sendError(res, e, 'খরচ লোড করতে ব্যর্থ'); }
  }

  async createExpense(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const expense = await AccountingModel.createExpense(tenantUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data: expense, message: 'খরচ যোগ হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'খরচ যোগ করতে ব্যর্থ'); }
  }

  async updateExpense(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const expense = await AccountingModel.updateExpense(tenantUuid, req.params.expenseUuid, req.body);
      if (!expense) return res.status(404).json({ success: false, message: 'খরচ পাওয়া যায়নি' });
      return res.json({ success: true, data: expense, message: 'খরচ আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'খরচ আপডেট করতে ব্যর্থ'); }
  }

  async deleteExpense(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      await AccountingModel.deleteExpense(tenantUuid, req.params.expenseUuid);
      return res.json({ success: true, message: 'খরচ মুছে ফেলা হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'খরচ মুছতে ব্যর্থ'); }
  }

  // ─── Payment Methods ──────────────────────────────────────────────────────

  async listPaymentMethods(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const isActive = req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined;
      const methods = await AccountingModel.listPaymentMethods(tenantUuid, { isActive });
      return res.json({ success: true, data: methods });
    } catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট পদ্ধতি লোড করতে ব্যর্থ'); }
  }

  async createPaymentMethod(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const method = await AccountingModel.createPaymentMethod(tenantUuid, req.body);
      return res.status(201).json({ success: true, data: method, message: 'পেমেন্ট পদ্ধতি তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট পদ্ধতি তৈরি করতে ব্যর্থ'); }
  }

  async updatePaymentMethod(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const method = await AccountingModel.updatePaymentMethod(tenantUuid, req.params.methodUuid, req.body);
      if (!method) return res.status(404).json({ success: false, message: 'পেমেন্ট পদ্ধতি পাওয়া যায়নি' });
      return res.json({ success: true, data: method, message: 'পেমেন্ট পদ্ধতি আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট পদ্ধতি আপডেট করতে ব্যর্থ'); }
  }

  // ─── Payments ─────────────────────────────────────────────────────────────

  async listPayments(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const payments = await AccountingModel.listPayments(tenantUuid, {
        referenceType: req.query.reference_type,
        startDate: req.query.start_date,
        endDate: req.query.end_date,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data: payments });
    } catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট তালিকা লোড করতে ব্যর্থ'); }
  }

  async getPayment(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const payment = await AccountingModel.getPayment(tenantUuid, req.params.paymentUuid);
      if (!payment) return res.status(404).json({ success: false, message: 'পেমেন্ট পাওয়া যায়নি' });
      return res.json({ success: true, data: payment });
    } catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট লোড করতে ব্যর্থ'); }
  }

  async createPayment(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const payment = await AccountingModel.createPayment(tenantUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data: payment, message: 'পেমেন্ট রেকর্ড হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট রেকর্ড করতে ব্যর্থ'); }
  }

  // ─── Halkhata Events ──────────────────────────────────────────────────────

  async listHalkhataEvents(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const events = await AccountingModel.listHalkhataEvents(tenantUuid, {
        status: req.query.status,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data: events });
    } catch (e) { return TenantContext.sendError(res, e, 'হালখাতা ইভেন্ট লোড করতে ব্যর্থ'); }
  }

  async getHalkhataEvent(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const event = await AccountingModel.getHalkhataEvent(tenantUuid, req.params.eventUuid);
      if (!event) return res.status(404).json({ success: false, message: 'হালখাতা ইভেন্ট পাওয়া যায়নি' });
      return res.json({ success: true, data: event });
    } catch (e) { return TenantContext.sendError(res, e, 'হালখাতা ইভেন্ট লোড করতে ব্যর্থ'); }
  }

  async createHalkhataEvent(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const event = await AccountingModel.createHalkhataEvent(tenantUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data: event, message: 'হালখাতা ইভেন্ট তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'হালখাতা ইভেন্ট তৈরি করতে ব্যর্থ'); }
  }

  async updateHalkhataEvent(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const event = await AccountingModel.updateHalkhataEvent(tenantUuid, req.params.eventUuid, req.body);
      if (!event) return res.status(404).json({ success: false, message: 'হালখাতা ইভেন্ট পাওয়া যায়নি' });
      return res.json({ success: true, data: event, message: 'হালখাতা ইভেন্ট আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'হালখাতা ইভেন্ট আপডেট করতে ব্যর্থ'); }
  }

  async sendHalkhataInvitations(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const customerUuids = Array.isArray(req.body.customer_uuids) ? req.body.customer_uuids : [];
      if (!customerUuids.length) {
        return res.status(400).json({ success: false, message: 'customer_uuids প্রয়োজন' });
      }
      const invitations = await AccountingModel.sendHalkhataInvitations(
        tenantUuid, req.params.eventUuid, customerUuids, req.user?.id,
      );
      return res.status(201).json({
        success: true,
        data: invitations,
        message: `${invitations.length} টি আমন্ত্রণ পাঠানো হয়েছে`,
      });
    } catch (e) { return TenantContext.sendError(res, e, 'আমন্ত্রণ পাঠাতে ব্যর্থ'); }
  }

  async recordHalkhataAttendance(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const result = await AccountingModel.recordHalkhataAttendance(
        tenantUuid, req.params.invitationUuid, req.body, req.user?.id,
      );
      return res.json({ success: true, data: result, message: 'উপস্থিতি রেকর্ড হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'উপস্থিতি রেকর্ড করতে ব্যর্থ'); }
  }
}

module.exports = new AccountingController();

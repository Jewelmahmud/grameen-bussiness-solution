const AccountingModel = require('../models/AccountingModel');
const CashBookModel = require('../models/CashBookModel');
const LedgerReportModel = require('../models/LedgerReportModel');
const TenantContext = require('../utils/tenantContext');
const { staffOptions } = require('../approvals/queueRules');

class AccountingController {
  // ─── Chart of Accounts ────────────────────────────────────────────────────

  async listAccounts(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const isActive = req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined;
      const accounts = await AccountingModel.listAccounts(scope, {
        type: req.query.type,
        isActive,
        parentUuid: req.query.parent_uuid,
      });
      return res.json({ success: true, data: accounts });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট তালিকা লোড করতে ব্যর্থ'); }
  }

  async getAccount(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const account = await AccountingModel.getAccount(scope, req.params.accountUuid);
      if (!account) return res.status(404).json({ success: false, message: 'অ্যাকাউন্ট পাওয়া যায়নি' });
      return res.json({ success: true, data: account });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট লোড করতে ব্যর্থ'); }
  }

  async createAccount(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const account = await AccountingModel.createAccount(scope, req.body, req.user?.id);
      return res.status(201).json({ success: true, data: account, message: 'অ্যাকাউন্ট তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট তৈরি করতে ব্যর্থ'); }
  }

  async updateAccount(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const account = await AccountingModel.updateAccount(scope, req.params.accountUuid, req.body);
      if (!account) return res.status(404).json({ success: false, message: 'অ্যাকাউন্ট পাওয়া যায়নি' });
      return res.json({ success: true, data: account, message: 'অ্যাকাউন্ট আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট আপডেট করতে ব্যর্থ'); }
  }

  async deleteAccount(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      await AccountingModel.deleteAccount(scope, req.params.accountUuid);
      return res.json({ success: true, message: 'অ্যাকাউন্ট মুছে ফেলা হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট মুছতে ব্যর্থ'); }
  }

  // ─── Journal Entries ──────────────────────────────────────────────────────

  async listJournalEntries(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const entries = await AccountingModel.listJournalEntries(scope, {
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
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const entry = await AccountingModel.getJournalEntry(scope, req.params.entryUuid);
      if (!entry) return res.status(404).json({ success: false, message: 'জার্নাল এন্ট্রি পাওয়া যায়নি' });
      return res.json({ success: true, data: entry });
    } catch (e) { return TenantContext.sendError(res, e, 'জার্নাল এন্ট্রি লোড করতে ব্যর্থ'); }
  }

  async createJournalEntry(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const entry = await AccountingModel.createJournalEntry(scope, req.body, req.user?.id);
      return res.status(201).json({ success: true, data: entry, message: 'জার্নাল এন্ট্রি তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'জার্নাল এন্ট্রি তৈরি করতে ব্যর্থ'); }
  }

  async postJournalEntry(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const result = await AccountingModel.postJournalEntry(scope, req.params.entryUuid, req.user?.id);
      return res.json({ success: true, data: result, message: 'জার্নাল এন্ট্রি পোস্ট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'জার্নাল এন্ট্রি পোস্ট করতে ব্যর্থ'); }
  }

  async cancelJournalEntry(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const result = await AccountingModel.cancelJournalEntry(scope, req.params.entryUuid);
      return res.json({ success: true, data: result, message: 'জার্নাল এন্ট্রি বাতিল হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'জার্নাল এন্ট্রি বাতিল করতে ব্যর্থ'); }
  }

  async reverseJournalEntry(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const result = await AccountingModel.reverseJournalEntry(scope, req.params.entryUuid, req.body || {}, req.user?.id);
      return res.status(201).json({ success: true, data: result, message: 'জার্নাল এন্ট্রি রিভার্স হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'জার্নাল এন্ট্রি রিভার্স করতে ব্যর্থ'); }
  }

  // ─── Default accounts and opening balances ────────────────────────────────

  async seedDefaultAccounts(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await AccountingModel.seedDefaultAccounts(scope);
      return res.json({ success: true, data, message: 'ডিফল্ট অ্যাকাউন্ট তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ডিফল্ট অ্যাকাউন্ট তৈরি করতে ব্যর্থ'); }
  }

  async setOpeningBalance(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await AccountingModel.setOpeningBalance(scope, req.params.accountUuid, req.body && req.body.amount);
      return res.json({ success: true, data, message: 'প্রারম্ভিক জের সংরক্ষিত হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'প্রারম্ভিক জের সংরক্ষণ করতে ব্যর্থ'); }
  }

  // ─── Cash book ────────────────────────────────────────────────────────────

  async cashBook(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const book = await CashBookModel.load(scope, {
        start: req.query.start_date,
        end: req.query.end_date,
        method: req.query.method,
      });
      return res.json({ success: true, data: book });
    } catch (e) { return TenantContext.sendError(res, e, 'ক্যাশ বুক লোড করতে ব্যর্থ'); }
  }

  // ─── Ledger reports ───────────────────────────────────────────────────────

  async trialBalance(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await LedgerReportModel.trialBalance(scope, { start: req.query.start_date, end: req.query.end_date });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'রেওয়ামিল লোড করতে ব্যর্থ'); }
  }

  async profitAndLoss(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await LedgerReportModel.profitAndLoss(scope, { start: req.query.start_date, end: req.query.end_date });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'লাভ-ক্ষতি বিবরণী লোড করতে ব্যর্থ'); }
  }

  async balanceSheet(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await LedgerReportModel.balanceSheet(scope, { asOf: req.query.as_of_date });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ব্যালেন্স শিট লোড করতে ব্যর্থ'); }
  }

  async accountStatement(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await LedgerReportModel.accountStatement(scope, req.params.accountUuid, {
        start: req.query.start_date, end: req.query.end_date,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট বিবরণী লোড করতে ব্যর্থ'); }
  }

  async cashFlow(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await LedgerReportModel.cashFlow(scope, {
        start: req.query.start_date, end: req.query.end_date,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'নগদ প্রবাহ বিবরণী লোড করতে ব্যর্থ'); }
  }

  // ─── Inter-Account Transfers ──────────────────────────────────────────────

  async listTransfers(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await AccountingModel.listAccountTransfers(scope, {
        startDate: req.query.start_date,
        endDate: req.query.end_date,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট ট্রান্সফার লোড করতে ব্যর্থ'); }
  }

  async createTransfer(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await AccountingModel.createAccountTransfer(scope, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'অ্যাকাউন্ট ট্রান্সফার সম্পন্ন হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'অ্যাকাউন্ট ট্রান্সফার করতে ব্যর্থ'); }
  }

  // ─── Expense Categories ───────────────────────────────────────────────────

  async listExpenseCategories(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const isActive = req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined;
      const cats = await AccountingModel.listExpenseCategories(scope, { isActive });
      return res.json({ success: true, data: cats });
    } catch (e) { return TenantContext.sendError(res, e, 'খরচের ক্যাটাগরি লোড করতে ব্যর্থ'); }
  }

  async createExpenseCategory(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const cat = await AccountingModel.createExpenseCategory(scope, req.body);
      return res.status(201).json({ success: true, data: cat, message: 'ক্যাটাগরি তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ক্যাটাগরি তৈরি করতে ব্যর্থ'); }
  }

  async updateExpenseCategory(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const cat = await AccountingModel.updateExpenseCategory(scope, req.params.categoryUuid, req.body);
      if (!cat) return res.status(404).json({ success: false, message: 'ক্যাটাগরি পাওয়া যায়নি' });
      return res.json({ success: true, data: cat, message: 'ক্যাটাগরি আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ক্যাটাগরি আপডেট করতে ব্যর্থ'); }
  }

  async deleteExpenseCategory(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      await AccountingModel.deleteExpenseCategory(scope, req.params.categoryUuid);
      return res.json({ success: true, message: 'ক্যাটাগরি মুছে ফেলা হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ক্যাটাগরি মুছতে ব্যর্থ'); }
  }

  // ─── Expenses ─────────────────────────────────────────────────────────────

  async listExpenses(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const expenses = await AccountingModel.listExpenses(scope, {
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
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const expense = await AccountingModel.getExpense(scope, req.params.expenseUuid);
      if (!expense) return res.status(404).json({ success: false, message: 'খরচ পাওয়া যায়নি' });
      return res.json({ success: true, data: expense });
    } catch (e) { return TenantContext.sendError(res, e, 'খরচ লোড করতে ব্যর্থ'); }
  }

  async createExpense(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const expense = await AccountingModel.createExpense(scope, req.body, req.user?.id, ...staffOptions(req));
      return res.status(201).json({
        success: true, data: expense, message: expense?.queued ? 'অনুমোদনের জন্য পাঠানো হয়েছে' : 'খরচ যোগ হয়েছে',
      });
    } catch (e) { return TenantContext.sendError(res, e, 'খরচ যোগ করতে ব্যর্থ'); }
  }

  async updateExpense(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const expense = await AccountingModel.updateExpense(scope, req.params.expenseUuid, req.body, ...staffOptions(req));
      if (!expense) return res.status(404).json({ success: false, message: 'খরচ পাওয়া যায়নি' });
      return res.json({ success: true, data: expense, message: 'খরচ আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'খরচ আপডেট করতে ব্যর্থ'); }
  }

  async deleteExpense(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      await AccountingModel.deleteExpense(scope, req.params.expenseUuid);
      return res.json({ success: true, message: 'খরচ মুছে ফেলা হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'খরচ মুছতে ব্যর্থ'); }
  }

  // ─── Payment Methods ──────────────────────────────────────────────────────

  async listPaymentMethods(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const isActive = req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined;
      const methods = await AccountingModel.listPaymentMethods(scope, { isActive });
      return res.json({ success: true, data: methods });
    } catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট পদ্ধতি লোড করতে ব্যর্থ'); }
  }

  async createPaymentMethod(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const method = await AccountingModel.createPaymentMethod(scope, req.body);
      return res.status(201).json({ success: true, data: method, message: 'পেমেন্ট পদ্ধতি তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট পদ্ধতি তৈরি করতে ব্যর্থ'); }
  }

  async updatePaymentMethod(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const method = await AccountingModel.updatePaymentMethod(scope, req.params.methodUuid, req.body);
      if (!method) return res.status(404).json({ success: false, message: 'পেমেন্ট পদ্ধতি পাওয়া যায়নি' });
      return res.json({ success: true, data: method, message: 'পেমেন্ট পদ্ধতি আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট পদ্ধতি আপডেট করতে ব্যর্থ'); }
  }

  // ─── Payments ─────────────────────────────────────────────────────────────

  async listPayments(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const payments = await AccountingModel.listPayments(scope, {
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
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const payment = await AccountingModel.getPayment(scope, req.params.paymentUuid);
      if (!payment) return res.status(404).json({ success: false, message: 'পেমেন্ট পাওয়া যায়নি' });
      return res.json({ success: true, data: payment });
    } catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট লোড করতে ব্যর্থ'); }
  }

  async createPayment(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const payment = await AccountingModel.createPayment(scope, req.body, req.user?.id, ...staffOptions(req));
      return res.status(201).json({ success: true, data: payment, message: 'পেমেন্ট রেকর্ড হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'পেমেন্ট রেকর্ড করতে ব্যর্থ'); }
  }
}

module.exports = new AccountingController();

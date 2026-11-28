const express = require('express');
const router = express.Router();
const accountingController = require('../controllers/accountingController');
const accountingControlController = require('../controllers/accountingControlController');
const InputValidation = require('../middleware/inputValidation');

/**
 * Accounting Routes
 * Mounted under /api/v1/finance by financeRoutes.js
 *
 * Chart of Accounts:
 *   GET    /accounts                                List accounts
 *   POST   /accounts                                Create account
 *   GET    /accounts/:accountUuid                   Get account
 *   PUT    /accounts/:accountUuid                   Update account
 *   DELETE /accounts/:accountUuid                   Delete account
 *
 * Journal Entries:
 *   GET    /journal-entries                         List entries
 *   POST   /journal-entries                         Create entry (draft)
 *   GET    /journal-entries/:entryUuid              Get entry with lines
 *   POST   /journal-entries/:entryUuid/post         Post entry → updates ledger
 *   POST   /journal-entries/:entryUuid/cancel       Cancel draft entry
 *
 * Expenses:
 *   GET    /expenses                                List expenses
 *   POST   /expenses                                Create expense
 *   GET    /expenses/:expenseUuid                   Get expense
 *   PUT    /expenses/:expenseUuid                   Update expense
 *   DELETE /expenses/:expenseUuid                   Delete expense
 *
 * Expense Categories:
 *   GET    /expense-categories                      List categories
 *   POST   /expense-categories                      Create category
 *   PUT    /expense-categories/:categoryUuid        Update category
 *   DELETE /expense-categories/:categoryUuid        Delete category
 *
 * Payments:
 *   GET    /payments                                List payments
 *   POST   /payments                                Create payment
 *   GET    /payments/:paymentUuid                   Get payment
 *
 * Payment Methods:
 *   GET    /payment-methods                         List payment methods
 *   POST   /payment-methods                         Create payment method
 *   PUT    /payment-methods/:methodUuid             Update payment method
 *
 * Halkhata events, invitations and settings: see financeRoutes.js
 */

// ── Chart of Accounts ─────────────────────────────────────────────────────────

router.get('/accounts', (req, res) => accountingController.listAccounts(req, res));

router.post(
  '/accounts',
  InputValidation.validate({
    body: {
      account_code: { type: 'string', required: true, maxLength: 50 },
      account_name: { type: 'string', required: true, maxLength: 255 },
      account_type: { type: 'string', required: true, maxLength: 50 },
      account_category: { type: 'string', required: false, maxLength: 100 },
    },
  }),
  (req, res) => accountingController.createAccount(req, res),
);

router.post('/accounts/defaults', (req, res) => accountingController.seedDefaultAccounts(req, res));

router.get('/accounts/:accountUuid', (req, res) => accountingController.getAccount(req, res));

router.put(
  '/accounts/:accountUuid/opening-balance',
  InputValidation.validate({ body: { amount: { type: 'decimal', required: true } } }),
  (req, res) => accountingController.setOpeningBalance(req, res),
);

router.put(
  '/accounts/:accountUuid',
  InputValidation.validate({
    body: {
      account_name: { type: 'string', required: false, maxLength: 255 },
      account_category: { type: 'string', required: false, maxLength: 100 },
      description: { type: 'string', required: false, maxLength: 1000 },
    },
  }),
  (req, res) => accountingController.updateAccount(req, res),
);

router.delete('/accounts/:accountUuid', (req, res) => accountingController.deleteAccount(req, res));

// ── Journal Entries ───────────────────────────────────────────────────────────

router.get(
  '/journal-entries',
  InputValidation.validate({
    query: {
      status: { type: 'string', required: false },
      start_date: { type: 'string', required: false },
      end_date: { type: 'string', required: false },
      limit: { type: 'integer', required: false },
      offset: { type: 'integer', required: false },
    },
  }),
  (req, res) => accountingController.listJournalEntries(req, res),
);

router.post(
  '/journal-entries',
  InputValidation.validate({
    body: {
      description: { type: 'string', required: true, maxLength: 1000 },
      entry_date: { type: 'string', required: false },
    },
  }),
  (req, res) => accountingController.createJournalEntry(req, res),
);

router.get('/journal-entries/:entryUuid', (req, res) => accountingController.getJournalEntry(req, res));
router.post('/journal-entries/:entryUuid/post', (req, res) => accountingController.postJournalEntry(req, res));
router.post('/journal-entries/:entryUuid/cancel', (req, res) => accountingController.cancelJournalEntry(req, res));
router.post(
  '/journal-entries/:entryUuid/reverse',
  InputValidation.validate({
    body: {
      entry_date: { type: 'string', required: false },
      date: { type: 'string', required: false },
      reason: { type: 'string', required: false, maxLength: 500 },
    },
  }),
  (req, res) => accountingController.reverseJournalEntry(req, res),
);

// ── Cash book ─────────────────────────────────────────────────────────────────

router.get('/cash-book', (req, res) => accountingController.cashBook(req, res));

// ── Ledger reports (read from posted ledger rows) ─────────────────────────────

router.get('/reports/trial-balance', (req, res) => accountingController.trialBalance(req, res));
router.get('/reports/profit-loss', (req, res) => accountingController.profitAndLoss(req, res));
router.get('/reports/balance-sheet', (req, res) => accountingController.balanceSheet(req, res));
router.get('/reports/cash-flow', (req, res) => accountingController.cashFlow(req, res));
router.get('/accounts/:accountUuid/statement', (req, res) => accountingController.accountStatement(req, res));

// ── Inter-Account Transfers ───────────────────────────────────────────────────

router.get(
  '/transfers',
  InputValidation.validate({
    query: {
      start_date: { type: 'string', required: false },
      end_date: { type: 'string', required: false },
      limit: { type: 'integer', required: false },
      offset: { type: 'integer', required: false },
    },
  }),
  (req, res) => accountingController.listTransfers(req, res),
);

router.post(
  '/transfers',
  InputValidation.validate({
    body: {
      from_account_uuid: { type: 'string', required: true, maxLength: 36 },
      to_account_uuid: { type: 'string', required: true, maxLength: 36 },
      amount: { type: 'decimal', required: true, custom: (v) => (Number(v) > 0 ? true : 'amount ইতিবাচক হতে হবে') },
      transfer_date: { type: 'string', required: false },
      description: { type: 'string', required: false, maxLength: 500 },
      reference: { type: 'string', required: false, maxLength: 100 },
    },
  }),
  (req, res) => accountingController.createTransfer(req, res),
);

// ── Expenses ──────────────────────────────────────────────────────────────────

router.get(
  '/expenses',
  InputValidation.validate({
    query: {
      start_date: { type: 'string', required: false },
      end_date: { type: 'string', required: false },
      limit: { type: 'integer', required: false },
      offset: { type: 'integer', required: false },
    },
  }),
  (req, res) => accountingController.listExpenses(req, res),
);

router.post(
  '/expenses',
  InputValidation.validate({
    body: {
      amount: { type: 'decimal', required: true, custom: (v) => (Number(v) > 0 ? true : 'amount ইতিবাচক হতে হবে') },
      expense_date: { type: 'string', required: false },
      description: { type: 'string', required: false, maxLength: 1000 },
    },
  }),
  (req, res) => accountingController.createExpense(req, res),
);

router.get('/expenses/:expenseUuid', (req, res) => accountingController.getExpense(req, res));
router.put('/expenses/:expenseUuid', (req, res) => accountingController.updateExpense(req, res));
router.delete('/expenses/:expenseUuid', (req, res) => accountingController.deleteExpense(req, res));

// ── Expense Categories ────────────────────────────────────────────────────────

router.get('/expense-categories', (req, res) => accountingController.listExpenseCategories(req, res));

router.post(
  '/expense-categories',
  InputValidation.validate({
    body: { name: { type: 'string', required: true, maxLength: 255 } },
  }),
  (req, res) => accountingController.createExpenseCategory(req, res),
);

router.put('/expense-categories/:categoryUuid', (req, res) => accountingController.updateExpenseCategory(req, res));
router.delete('/expense-categories/:categoryUuid', (req, res) => accountingController.deleteExpenseCategory(req, res));

// ── Payments ──────────────────────────────────────────────────────────────────

router.get(
  '/payments',
  InputValidation.validate({
    query: {
      reference_type: { type: 'string', required: false },
      start_date: { type: 'string', required: false },
      end_date: { type: 'string', required: false },
      limit: { type: 'integer', required: false },
      offset: { type: 'integer', required: false },
    },
  }),
  (req, res) => accountingController.listPayments(req, res),
);

router.post(
  '/payments',
  InputValidation.validate({
    body: {
      amount: { type: 'decimal', required: true, custom: (v) => (Number(v) > 0 ? true : 'amount ইতিবাচক হতে হবে') },
      payment_method_uuid: { type: 'string', required: true, maxLength: 36 },
      payment_type: { type: 'string', required: false, maxLength: 50 },
      payment_date: { type: 'string', required: false },
    },
  }),
  (req, res) => accountingController.createPayment(req, res),
);

router.get('/payments/:paymentUuid', (req, res) => accountingController.getPayment(req, res));

// ── Payment Methods ───────────────────────────────────────────────────────────

router.get('/payment-methods', (req, res) => accountingController.listPaymentMethods(req, res));

router.post(
  '/payment-methods',
  InputValidation.validate({
    body: {
      name: { type: 'string', required: true, maxLength: 100 },
      type: { type: 'string', required: false, maxLength: 50 },
    },
  }),
  (req, res) => accountingController.createPaymentMethod(req, res),
);

router.put('/payment-methods/:methodUuid', (req, res) => accountingController.updatePaymentMethod(req, res));

// ── Fiscal Periods & Year Close ───────────────────────────────────────────────

router.get('/fiscal-periods', (req, res) => accountingControlController.listFiscalPeriods(req, res));
router.post('/fiscal-periods', (req, res) => accountingControlController.createFiscalPeriod(req, res));
router.post('/fiscal-periods/:periodUuid/close', (req, res) => accountingControlController.closeFiscalPeriod(req, res));

// ── Bank Accounts, Bank Book & Reconciliation ─────────────────────────────────

router.get('/bank-accounts', (req, res) => accountingControlController.listBankAccounts(req, res));
router.post('/bank-accounts', (req, res) => accountingControlController.createBankAccount(req, res));
router.get('/bank-accounts/:bankAccountUuid/book', (req, res) => accountingControlController.getBankBook(req, res));
router.post('/bank-accounts/:bankAccountUuid/reconcile', (req, res) => accountingControlController.reconcileBankAccount(req, res));

// ── Cheques & Post-Dated Cheques (PDC) ────────────────────────────────────────

router.get('/cheques', (req, res) => accountingControlController.listCheques(req, res));
router.post('/cheques', (req, res) => accountingControlController.createCheque(req, res));
router.patch('/cheques/:chequeUuid/status', (req, res) => accountingControlController.updateChequeStatus(req, res));

// ── Petty Cash ────────────────────────────────────────────────────────────────

router.get('/petty-cash', (req, res) => accountingControlController.listPettyCash(req, res));
router.post('/petty-cash', (req, res) => accountingControlController.createPettyCashVoucher(req, res));

module.exports = router;

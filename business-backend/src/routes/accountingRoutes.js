const express = require('express');
const router = express.Router();
const accountingController = require('../controllers/accountingController');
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
 * Halkhata Events:
 *   GET    /halkhata/events                                     List events
 *   POST   /halkhata/events                                     Create event
 *   GET    /halkhata/events/:eventUuid                          Get event (with invitations)
 *   PUT    /halkhata/events/:eventUuid                          Update event
 *   POST   /halkhata/events/:eventUuid/invitations              Send invitations
 *   POST   /halkhata/invitations/:invitationUuid/attend         Record attendance/payment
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

router.get('/accounts/:accountUuid', (req, res) => accountingController.getAccount(req, res));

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

// ── Halkhata Events ───────────────────────────────────────────────────────────

router.get('/halkhata/events', (req, res) => accountingController.listHalkhataEvents(req, res));

router.post(
  '/halkhata/events',
  InputValidation.validate({
    body: {
      event_name: { type: 'string', required: true, maxLength: 255 },
      event_date: { type: 'string', required: true },
      venue: { type: 'string', required: false, maxLength: 255 },
    },
  }),
  (req, res) => accountingController.createHalkhataEvent(req, res),
);

router.get('/halkhata/events/:eventUuid', (req, res) => accountingController.getHalkhataEvent(req, res));
router.put('/halkhata/events/:eventUuid', (req, res) => accountingController.updateHalkhataEvent(req, res));

router.post(
  '/halkhata/events/:eventUuid/invitations',
  InputValidation.validate({
    body: { customer_uuids: { type: 'string', required: true } },
  }),
  (req, res) => accountingController.sendHalkhataInvitations(req, res),
);

router.post(
  '/halkhata/invitations/:invitationUuid/attend',
  InputValidation.validate({
    body: {
      amount_paid: { type: 'decimal', required: false },
      treat_received: { type: 'string', required: false, maxLength: 255 },
    },
  }),
  (req, res) => accountingController.recordHalkhataAttendance(req, res),
);

module.exports = router;

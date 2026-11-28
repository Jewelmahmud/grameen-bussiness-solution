const express = require('express');
const router = express.Router();
const halkhataController = require('../controllers/halkhataController');
const smsController = require('../controllers/smsController');
const halkhataEvents = require('../controllers/halkhataEventController');
const { requireFeature } = require('../middleware/entitlements');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');
const accountingRoutes = require('./accountingRoutes');

/**
 * Finance Routes
 * Base path: /api/v1/finance
 *
 * Legacy Halkhata (mobile Halkhata screen — customer dues):
 *   GET  /halkhata           customers with outstanding dues
 *   POST /halkhata/payment   collect a due payment
 *
 * Accounting (chart of accounts, journal entries, expenses, payments, halkhata events):
 *   → mounted via accountingRoutes (see accountingRoutes.js for full contract)
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

// GET /api/v1/finance/halkhata — customers with outstanding dues (mobile Halkhata screen)
router.get('/halkhata', (req, res) => halkhataController.listHalkhata(req, res));

// GET /api/v1/finance/halkhata/ageing?as_of_date= — receivable ageing buckets
router.get('/halkhata/ageing', (req, res) => halkhataController.ageing(req, res));

// POST /api/v1/finance/halkhata/payment — record a due collection (mobile Halkhata screen)
router.post(
  '/halkhata/payment',
  InputValidation.validate({
    body: {
      amount: { type: 'decimal', required: true, custom: (v) => (Number(v) > 0 ? true : 'amount ইতিবাচক সংখ্যা হতে হবে') },
    },
  }),
  (req, res) => halkhataController.collectPayment(req, res),
);

// POST /api/v1/finance/halkhata/writeoff — write off (part of) an uncollectable customer due
router.post(
  '/halkhata/writeoff',
  InputValidation.validate({
    body: {
      amount: { type: 'decimal', required: true, custom: (v) => (Number(v) > 0 ? true : 'amount ইতিবাচক সংখ্যা হতে হবে') },
    },
  }),
  (req, res) => halkhataController.writeOffDue(req, res),
);

// GET /api/v1/finance/halkhata/customers/:customerUuid/statement — one customer's dues for a period
router.get('/halkhata/customers/:customerUuid/statement', (req, res) => halkhataController.statement(req, res));

// SMS due reminders (plan features khata + sms)
router.get('/halkhata/reminders', requireFeature('sms'), (req, res) => smsController.preview(req, res));
router.post('/halkhata/reminders', requireFeature('sms'), (req, res) => smsController.send(req, res));
router.get('/halkhata/reminders/log', requireFeature('sms'), (req, res) => smsController.log(req, res));

// Halkhata events and invitations, settings, earlier dues in the books
router.get('/halkhata/events', halkhataEvents.listEvents);
router.post('/halkhata/events', halkhataEvents.createEvent);
router.get('/halkhata/events/:eventUuid', halkhataEvents.getEvent);
router.put('/halkhata/events/:eventUuid', halkhataEvents.updateEvent);
router.post('/halkhata/events/:eventUuid/invitations', halkhataEvents.invite);
router.post('/halkhata/events/:eventUuid/send-sms', requireFeature('sms'), halkhataEvents.sendInvitations);
router.post('/halkhata/invitations/:invitationUuid/attend', halkhataEvents.attend);
router.get('/halkhata/settings', halkhataEvents.getSettings);
router.put('/halkhata/settings', halkhataEvents.saveSettings);
router.get('/halkhata/opening-dues', halkhataEvents.openingDues);
router.post('/halkhata/opening-dues/post', halkhataEvents.postOpeningDues);

// Accounting sub-routes (accounts, journal entries, expenses, payments, payment methods, halkhata events)
router.use('/', accountingRoutes);

module.exports = router;

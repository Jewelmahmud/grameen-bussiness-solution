const express = require('express');
const router = express.Router();
const recurringController = require('../controllers/recurringController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get('/plans', (req, res) => recurringController.listPlans(req, res));
router.post('/plans', (req, res) => recurringController.createPlan(req, res));
router.get('/subscriptions', (req, res) => recurringController.listSubscriptions(req, res));
router.post('/subscriptions', (req, res) => recurringController.createSubscription(req, res));
router.get('/invoices', (req, res) => recurringController.listInvoices(req, res));
router.post('/subscriptions/:subscriptionUuid/bill', (req, res) => recurringController.generateInvoice(req, res));
router.patch('/invoices/:invoiceUuid/pay', (req, res) => recurringController.markInvoicePaid(req, res));

module.exports = router;

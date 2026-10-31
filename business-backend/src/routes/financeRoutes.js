const express = require('express');
const router = express.Router();
const halkhataController = require('../controllers/halkhataController');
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

// Accounting sub-routes (accounts, journal entries, expenses, payments, payment methods, halkhata events)
router.use('/', accountingRoutes);

module.exports = router;

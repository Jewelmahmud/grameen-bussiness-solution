const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const InputValidation = require('../middleware/inputValidation');
const AuthMiddleware = require('../middleware/authMiddleware');
const { paymentInitiateLimiter, paymentReturnLimiter } = require('../middleware/rateLimit');

/**
 * Payment Routes
 * Base path: /api/v1/payment
 */

// Sanitize all inputs (except the gateway's IPN and browser returns, which are only used for tran_id/val_id)
router.use((req, res, next) => {
  if (req.path !== '/ipn' && !req.path.startsWith('/return/')) {
    InputValidation.sanitize()(req, res, next);
  } else {
    next();
  }
});

// POST /api/v1/payment/initiate  { planCode, period? }  - price (monthly/annual) and tenant come from our database
router.post('/initiate',
  paymentInitiateLimiter,
  AuthMiddleware.requireAuth,
  InputValidation.validate({
    body: {
      planCode: { type: 'string', required: false, maxLength: 50 },
      planId: { type: 'string', required: false, maxLength: 50 },
      period: { type: 'string', required: false, maxLength: 10 },
    },
  }),
  (req, res) => paymentController.initiate(req, res),
);

// POST /api/v1/payment/ipn (SSLCommerz IPN endpoint, public; verified with the gateway)
router.post('/ipn', express.urlencoded({ extended: true }), (req, res) => paymentController.handleIPN(req, res));

// POST /api/v1/payment/return/{success,fail,cancel} (public; the gateway POSTs the browser here).
// Success applies a gateway-verified payment; all three redirect to the app's result page.
['success', 'fail', 'cancel'].forEach((outcome) => {
  router.post(`/return/${outcome}`, paymentReturnLimiter, express.urlencoded({ extended: true }),
    (req, res) => paymentController.handleReturn(req, res, outcome));
});

// GET /api/v1/payment/success?tran_id=  - status of the caller's own payment
router.get('/success',
  AuthMiddleware.requireAuth,
  InputValidation.validate({
    query: {
      tran_id: { type: 'string', required: true, maxLength: 100 },
    },
  }),
  (req, res) => paymentController.success(req, res),
);

module.exports = router;

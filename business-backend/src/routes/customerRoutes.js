const express = require('express');
const router = express.Router();
const customerController = require('../controllers/customerController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * Customer Routes
 * Base path: /api/v1/customers
 *
 *   GET    /                      List customers (paginated, searchable)
 *   POST   /                      Create customer
 *   GET    /:userUuid             Get customer details
 *   PUT    /:userUuid             Update customer
 *   GET    /:userUuid/history     Purchase history
 *   GET    /:userUuid/balance     Outstanding balance
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get(
  '/',
  InputValidation.validate({
    query: {
      search: { type: 'string', required: false, maxLength: 100 },
      phone: { type: 'string', required: false, maxLength: 30 },
      customer_type: { type: 'string', required: false, maxLength: 50 },
      limit: { type: 'integer', required: false },
      offset: { type: 'integer', required: false },
    },
  }),
  (req, res) => customerController.listCustomers(req, res),
);

router.post(
  '/',
  InputValidation.validate({
    body: {
      name: { type: 'string', required: true, maxLength: 255 },
      phone: { type: 'string', required: false, maxLength: 20 },
      email: { type: 'string', required: false, maxLength: 255 },
      customer_type: { type: 'string', required: false, maxLength: 50 },
      opening_balance: { type: 'decimal', required: false },
      credit_limit: { type: 'decimal', required: false },
      notes: { type: 'string', required: false, maxLength: 1000 },
    },
  }),
  (req, res) => customerController.createCustomer(req, res),
);

router.get('/:userUuid', (req, res) => customerController.getCustomer(req, res));

router.put(
  '/:userUuid',
  InputValidation.validate({
    body: {
      name: { type: 'string', required: false, maxLength: 255 },
      phone: { type: 'string', required: false, maxLength: 20 },
      email: { type: 'string', required: false, maxLength: 255 },
      notes: { type: 'string', required: false, maxLength: 1000 },
      credit_limit: { type: 'decimal', required: false },
    },
  }),
  (req, res) => customerController.updateCustomer(req, res),
);

router.get(
  '/:userUuid/history',
  InputValidation.validate({
    query: {
      limit: { type: 'integer', required: false },
      offset: { type: 'integer', required: false },
    },
  }),
  (req, res) => customerController.getPurchaseHistory(req, res),
);

router.get('/:userUuid/balance', (req, res) => customerController.getCustomerBalance(req, res));

module.exports = router;

const express = require('express');
const router = express.Router();
const auditLogController = require('../controllers/auditLogController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get('/', (req, res) => auditLogController.list(req, res));

router.post(
  '/discount-check',
  InputValidation.validate({
    body: {
      subtotal: { type: 'decimal', required: true },
      discount_amount: { type: 'decimal', required: true },
      reason: { type: 'string', required: false, maxLength: 300 },
    },
  }),
  (req, res) => auditLogController.discountCheck(req, res),
);

module.exports = router;

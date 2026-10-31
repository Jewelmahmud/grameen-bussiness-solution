const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * Report Routes
 * Base path: /api/v1/reports
 * Consumed by business-mobile GET /reports/dashboard.
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get('/dashboard', (req, res) => reportController.dashboard(req, res));

router.get(
  '/profit-loss',
  InputValidation.validate({
    query: {
      start_date: { type: 'string', required: false },
      end_date:   { type: 'string', required: false },
    },
  }),
  (req, res) => reportController.profitAndLoss(req, res),
);

router.get(
  '/balance-sheet',
  InputValidation.validate({
    query: { as_of_date: { type: 'string', required: false } },
  }),
  (req, res) => reportController.balanceSheet(req, res),
);

router.get(
  '/sales',
  InputValidation.validate({
    query: {
      start_date: { type: 'string', required: false },
      end_date:   { type: 'string', required: false },
      group_by:   { type: 'string', required: false },
      limit:      { type: 'integer', required: false },
    },
  }),
  (req, res) => reportController.salesReport(req, res),
);

router.get('/inventory-valuation', (req, res) => reportController.inventoryValuation(req, res));

module.exports = router;

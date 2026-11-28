const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const vatController = require('../controllers/vatController');
const tdsController = require('../controllers/tdsController');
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
  '/dashboard-charts',
  InputValidation.validate({
    query: { days: { type: 'integer', required: false } },
  }),
  (req, res) => reportController.dashboardCharts(req, res),
);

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

router.get(
  '/analysis',
  InputValidation.validate({
    query: {
      start_date: { type: 'string', required: false },
      end_date: { type: 'string', required: false },
    },
  }),
  (req, res) => reportController.businessAnalysis(req, res),
);

router.get('/vat/summary', (req, res) => vatController.summary(req, res));
router.get('/vat/mushak-63/:orderUuid', (req, res) => vatController.mushak63(req, res));

// Bangladesh TDS / Withholding Tax (Phase 5 Item 7 Part 2)
router.get('/tds', (req, res) => tdsController.list(req, res));
router.post('/tds', (req, res) => tdsController.create(req, res));
router.patch('/tds/:tdsUuid/deposit', (req, res) => tdsController.markDeposited(req, res));

// Phase 5 Item 9 Part 2: Profitability, Branch Comparison & Global Search
router.get('/profitability', (req, res) => reportController.profitability(req, res));
router.get('/branches', (req, res) => reportController.branchComparison(req, res));
router.get('/search', (req, res) => reportController.globalSearch(req, res));

module.exports = router;

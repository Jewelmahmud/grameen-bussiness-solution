const express = require('express');
const router = express.Router();
const saleController = require('../controllers/saleController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * Sales Routes
 * Base path: /api/v1/sales
 *
 * - POST /pos            create a POS sale (auto-deducts inventory)
 * - POST /pos/batch      sync offline sales (POS desktop batch)
 * - GET  /               list sales
 *
 * Consumed by business-mobile (checkout) and business-pos (WPF) sync.
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

// POST /api/v1/sales/pos — deducts inventory in the same transaction
router.post(
  '/pos',
  (req, res, next) => {
    req.autoDeductInventory = true;
    next();
  },
  (req, res) => saleController.createPosSale(req, res),
);

// POST /api/v1/sales/pos/batch — offline sales sync (deducts inventory per sale)
router.post('/pos/batch', (req, res) => saleController.batchCreateSales(req, res));

// POST /api/v1/sales — explicit deduct flag in body (default true stays consistent)
router.post(
  '/',
  (req, res, next) => {
    req.autoDeductInventory = req.body?.deduct_inventory !== false;
    next();
  },
  (req, res) => saleController.createPosSale(req, res),
);

// GET /api/v1/sales
router.get('/', (req, res) => saleController.listSales(req, res));

module.exports = router;

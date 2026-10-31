const express = require('express');
const router = express.Router();
const inventoryController = require('../controllers/inventoryController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * Inventory Routes
 * Base path: /api/v1/inventory
 *
 * Warehouses:
 *   GET    /warehouses                          List warehouses
 *   POST   /warehouses                          Create warehouse
 *   GET    /warehouses/:warehouseUuid           Get warehouse
 *   PUT    /warehouses/:warehouseUuid           Update warehouse
 *   DELETE /warehouses/:warehouseUuid           Delete warehouse
 *
 * Stock:
 *   GET    /stock                               List stock levels (all products)
 *   GET    /stock/:productUuid                  Get stock for a specific product
 *
 * Movements:
 *   GET    /movements                           List stock movements
 *
 * Adjustments:
 *   GET    /adjustments                         List adjustments
 *   POST   /adjustments                         Create adjustment
 *   GET    /adjustments/:adjustmentUuid         Get adjustment with items
 *   POST   /adjustments/:adjustmentUuid/apply   Apply (approve) adjustment
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

// ── Warehouses ──────────────────────────────────────────────────────────────

router.get('/warehouses', (req, res) => inventoryController.listWarehouses(req, res));

router.post(
  '/warehouses',
  InputValidation.validate({
    body: {
      name: { type: 'string', required: true, maxLength: 255 },
      warehouse_type: { type: 'string', required: false, maxLength: 50 },
      city: { type: 'string', required: false, maxLength: 100 },
      district: { type: 'string', required: false, maxLength: 100 },
    },
  }),
  (req, res) => inventoryController.createWarehouse(req, res),
);

router.get('/warehouses/:warehouseUuid', (req, res) => inventoryController.getWarehouse(req, res));

router.put(
  '/warehouses/:warehouseUuid',
  InputValidation.validate({
    body: {
      name: { type: 'string', required: false, maxLength: 255 },
      warehouse_type: { type: 'string', required: false, maxLength: 50 },
      city: { type: 'string', required: false, maxLength: 100 },
    },
  }),
  (req, res) => inventoryController.updateWarehouse(req, res),
);

router.delete('/warehouses/:warehouseUuid', (req, res) => inventoryController.deleteWarehouse(req, res));

// ── Stock ────────────────────────────────────────────────────────────────────

router.get(
  '/stock',
  InputValidation.validate({
    query: {
      limit: { type: 'integer', required: false },
      offset: { type: 'integer', required: false },
    },
  }),
  (req, res) => inventoryController.listStock(req, res),
);

router.get('/stock/:productUuid', (req, res) => inventoryController.getProductStock(req, res));

// ── Movements ────────────────────────────────────────────────────────────────

router.get(
  '/movements',
  InputValidation.validate({
    query: {
      start_date: { type: 'string', required: false },
      end_date: { type: 'string', required: false },
      limit: { type: 'integer', required: false },
      offset: { type: 'integer', required: false },
    },
  }),
  (req, res) => inventoryController.listMovements(req, res),
);

// ── Adjustments ──────────────────────────────────────────────────────────────

router.get('/adjustments', (req, res) => inventoryController.listAdjustments(req, res));

router.post(
  '/adjustments',
  InputValidation.validate({
    body: {
      warehouse_uuid: { type: 'string', required: true, maxLength: 36 },
      reason: { type: 'string', required: false, maxLength: 500 },
    },
  }),
  (req, res) => inventoryController.createAdjustment(req, res),
);

router.get('/adjustments/:adjustmentUuid', (req, res) => inventoryController.getAdjustment(req, res));

router.post('/adjustments/:adjustmentUuid/apply', (req, res) => inventoryController.applyAdjustment(req, res));

module.exports = router;

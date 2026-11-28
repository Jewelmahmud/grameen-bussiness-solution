const express = require('express');
const router = express.Router();
const inventoryController = require('../controllers/inventoryController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');
const { requireFeature } = require('../middleware/entitlements');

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

// ── Stock Transfers (inventory_warehouse pack) ───────────────────────────────

router.get('/transfers', requireFeature('stock_transfer'), (req, res) => inventoryController.listTransfers(req, res));

router.post(
  '/transfers',
  requireFeature('stock_transfer'),
  InputValidation.validate({
    body: {
      from_warehouse_uuid: { type: 'string', required: true, maxLength: 36 },
      to_warehouse_uuid: { type: 'string', required: true, maxLength: 36 },
      notes: { type: 'string', required: false, maxLength: 500 },
    },
  }),
  (req, res) => inventoryController.createTransfer(req, res),
);

// ── Alerts, Dead Stock & Valuation ───────────────────────────────────────────

router.get('/alerts/low-stock', (req, res) => inventoryController.listLowStockAlerts(req, res));
router.get('/reports/dead-stock', (req, res) => inventoryController.getDeadStockReport(req, res));
router.get('/reports/valuation', (req, res) => inventoryController.getWeightedValuation(req, res));

// ── Batch & Expiry (batch_serial_expiry pack) ────────────────────────────────

router.get('/batches', requireFeature('batch_expiry'), (req, res) => inventoryController.listBatches(req, res));

router.post(
  '/batches',
  requireFeature('batch_expiry'),
  InputValidation.validate({
    body: {
      product_uuid: { type: 'string', required: true, maxLength: 36 },
      batch_number: { type: 'string', required: true, maxLength: 100 },
      expiry_date: { type: 'string', required: true, maxLength: 20 },
      manufacture_date: { type: 'string', required: false, maxLength: 20 },
      notes: { type: 'string', required: false, maxLength: 500 },
    },
  }),
  (req, res) => inventoryController.addBatch(req, res),
);

router.put('/batches/:productUuid/:batchId', requireFeature('batch_expiry'), (req, res) => inventoryController.updateBatch(req, res));
router.post('/batches/:productUuid/:batchId/write-off', requireFeature('batch_expiry'), (req, res) => inventoryController.writeOffBatch(req, res));

module.exports = router;

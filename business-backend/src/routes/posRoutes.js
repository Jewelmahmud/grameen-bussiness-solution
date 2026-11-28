const express = require('express');
const router = express.Router();
const saleController = require('../controllers/saleController');
const posSessionController = require('../controllers/posSessionController');
const posSyncController = require('../controllers/posSyncController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * POS Routes
 * Base path: /api/v1/pos
 *
 * Matches business-frontend services/posService.js contract:
 *   POST   /pos/sales                        (sale created without auto-deduct; caller
 *                                             then hits update-inventory explicitly)
 *   GET    /pos/sales                        (query: limit)
 *   GET    /pos/sales/:saleId
 *   PATCH  /pos/sales/:saleId/status
 *   POST   /pos/sales/:saleId/update-inventory
 *   GET    /pos/inventory                    (query: productIds=comma,separated)
 *   POST   /pos/check-stock                  ({ productId, quantity })
 *   GET    /pos/products                     (query: category, search)
 *   GET    /pos/products/barcode/:barcode
 *   GET    /pos/reports/sales                (query: startDate, endDate, groupBy)
 *   GET    /pos/reports/inventory-movement   (query: startDate, endDate)
 *   POST   /pos/sync/offline-sales           ({ sales: [...] })
 *   POST   /pos/sync/inventory               ({ changes: [...] })
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

// Products & inventory (read)
router.get('/products', (req, res) => saleController.getPosProducts(req, res));
router.get(
  '/products/barcode/:barcode',
  InputValidation.validate({
    params: { barcode: { type: 'string', required: true, maxLength: 100 } },
  }),
  (req, res) => saleController.getPosProductByBarcode(req, res),
);
router.get('/inventory', (req, res) => saleController.getInventory(req, res));
router.post('/check-stock', (req, res) => saleController.checkStock(req, res));

// Sales
router.post(
  '/sales',
  (req, res, next) => {
    // posService calls update-inventory as a separate explicit step
    req.autoDeductInventory = false;
    req.forceChannel = 'pos';
    next();
  },
  (req, res) => saleController.createPosSale(req, res),
);
router.get('/sales', (req, res) => saleController.listSales(req, res));
router.get(
  '/sales/:saleId',
  InputValidation.validate({ params: { saleId: { type: 'uuid', required: true } } }),
  (req, res) => saleController.getSale(req, res),
);
router.patch(
  '/sales/:saleId/status',
  InputValidation.validate({ params: { saleId: { type: 'uuid', required: true } } }),
  (req, res) => saleController.updateSaleStatus(req, res),
);
router.post(
  '/sales/:saleId/update-inventory',
  InputValidation.validate({ params: { saleId: { type: 'uuid', required: true } } }),
  (req, res) => saleController.updateInventoryAfterSale(req, res),
);

// Reports
router.get('/reports/sales', (req, res) => saleController.salesReport(req, res));
router.get('/reports/inventory-movement', (req, res) => saleController.inventoryMovementReport(req, res));

// Sync
router.get('/sync/delta', (req, res) => posSyncController.delta(req, res));
router.get('/sync/status', (req, res) => posSyncController.status(req, res));
router.post('/sync/offline-sales', (req, res, next) => {
  req.forceChannel = 'pos';
  next();
}, (req, res) => saleController.batchCreateSales(req, res));
router.post('/sync/inventory', (req, res) => saleController.syncInventory(req, res));

// POS Shifts & Z-Report (Phase 6)
router.get('/sessions', (req, res) => posSessionController.list(req, res));
router.get('/sessions/current', (req, res) => posSessionController.current(req, res));
router.post('/sessions/open', (req, res) => posSessionController.open(req, res));
router.get('/sessions/:sessionUuid/z-report', (req, res) => posSessionController.zReport(req, res));
router.post('/sessions/:sessionUuid/close', (req, res) => posSessionController.close(req, res));

module.exports = router;

const express = require('express');
const router = express.Router();
const saleController = require('../controllers/saleController');
const returnController = require('../controllers/returnController');
const salesDocController = require('../controllers/salesDocController');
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

// Customer returns: create (pending), approve (stock back, refund recorded), reject
router.get('/returns', (req, res) => returnController.list(req, res));
router.post('/returns', (req, res) => returnController.create(req, res));
router.patch(
  '/returns/:returnUuid/approve',
  InputValidation.validate({ params: { returnUuid: { type: 'uuid', required: true } } }),
  (req, res) => returnController.approve(req, res),
);
router.patch(
  '/returns/:returnUuid/reject',
  InputValidation.validate({ params: { returnUuid: { type: 'uuid', required: true } } }),
  (req, res) => returnController.reject(req, res),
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

// Sales Documents: Quotations, Proforma Invoices & Partial Delivery Challans (Phase 5 Item 5)
router.get('/salespeople', (req, res) => salesDocController.listSalespeople(req, res));
// Sales orders: each delivery makes a sale for the delivered goods
router.get('/orders', (req, res) => salesDocController.listOrders(req, res));
router.post('/orders', (req, res) => salesDocController.createOrder(req, res));
router.get('/orders/:orderUuid', (req, res) => salesDocController.getOrder(req, res));
router.post('/orders/:orderUuid/deliveries', (req, res) => salesDocController.deliverOrder(req, res));
router.post('/orders/:orderUuid/cancel', (req, res) => salesDocController.cancelOrder(req, res));
router.post('/quotations/:orderUuid/to-order', (req, res) => salesDocController.quotationToOrder(req, res));
router.get('/quotations', (req, res) => salesDocController.listQuotations(req, res));
router.post('/quotations', (req, res) => salesDocController.createQuotation(req, res));
router.post('/quotations/:orderUuid/convert', (req, res) => salesDocController.convertQuotation(req, res));
router.get('/proformas', (req, res) => salesDocController.listProformas(req, res));
router.post('/proformas', (req, res) => salesDocController.createProforma(req, res));
router.get('/:orderUuid/deliveries', (req, res) => salesDocController.listDeliveries(req, res));
router.post('/:orderUuid/deliveries', (req, res) => salesDocController.createPartialDelivery(req, res));
router.get('/:orderUuid/challan', (req, res) => salesDocController.getDeliveryChallan(req, res));

// One sale or sales document with its lines. Kept below the named paths above.
router.get('/:orderUuid', (req, res) => saleController.getSale(req, res));

// GET /api/v1/sales
router.get('/', (req, res) => saleController.listSales(req, res));

module.exports = router;

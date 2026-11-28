const express = require('express');
const router = express.Router();
const purchasingController = require('../controllers/purchasingController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * Purchasing Routes
 * Base path: /api/v1/purchasing
 *
 * Suppliers:
 *   GET    /suppliers                            List suppliers
 *   POST   /suppliers                            Create supplier
 *   GET    /suppliers/:supplierUuid              Get supplier
 *   PUT    /suppliers/:supplierUuid              Update supplier
 *   DELETE /suppliers/:supplierUuid              Delete supplier
 *   GET    /suppliers/:supplierUuid/advances     Advance left and advances paid
 *   POST   /suppliers/:supplierUuid/advances     Pay a supplier in advance
 *   POST   /purchase-orders/:poUuid/apply-advance  Use the advance against an order
 *
 * Purchase Orders:
 *   GET    /purchase-orders                      List POs
 *   POST   /purchase-orders                      Create PO
 *   GET    /purchase-orders/:poUuid              Get PO (with items)
 *   PATCH  /purchase-orders/:poUuid/status       Update PO status
 *   POST   /purchase-orders/:poUuid/receive      Goods receipt — updates stock
 *   GET    /purchase-orders/:poUuid/payments     Payments made to the supplier on this order
 *   POST   /purchase-orders/:poUuid/payments     Pay the supplier (never more than is still owed)
 *
 * Requisitions (request to buy):
 *   GET    /requisitions                         List requisitions (?status=)
 *   POST   /requisitions                         Ask for goods
 *   GET    /requisitions/:uuid                   One requisition with lines
 *   POST   /requisitions/:uuid/approve|reject|cancel   Decide (approval right)
 *   POST   /requisitions/:uuid/convert           Make the purchase order
 *
 * Goods received notes (written by every receipt):
 *   GET    /goods-receipts                       List (?po_uuid=)
 *   GET    /goods-receipts/:grnUuid              One note with lines
 *
 * Purchase Returns:
 *   GET    /purchase-returns                     List returns
 *   POST   /purchase-returns                     Create return (deducts stock)
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

// ── Suppliers ─────────────────────────────────────────────────────

router.get(
  '/suppliers',
  InputValidation.validate({
    query: {
      search:    { type: 'string',  required: false, maxLength: 100 },
      is_active: { type: 'string',  required: false },
      limit:     { type: 'integer', required: false },
      offset:    { type: 'integer', required: false },
    },
  }),
  (req, res) => purchasingController.listSuppliers(req, res),
);

router.get('/suppliers/balances', (req, res) => purchasingController.listSupplierBalances(req, res));

router.post(
  '/suppliers',
  InputValidation.validate({
    body: {
      name:  { type: 'string', required: true,  maxLength: 255 },
      phone: { type: 'string', required: true,  maxLength: 20  },
      email: { type: 'string', required: false, maxLength: 255 },
    },
  }),
  (req, res) => purchasingController.createSupplier(req, res),
);

router.get('/suppliers/:supplierUuid/statement', (req, res) => purchasingController.getSupplierStatement(req, res));
router.get('/suppliers/:supplierUuid/advances', (req, res) => purchasingController.getSupplierAdvances(req, res));
router.post('/suppliers/:supplierUuid/advances', (req, res) => purchasingController.createSupplierAdvance(req, res));
router.get('/suppliers/:supplierUuid',    (req, res) => purchasingController.getSupplier(req, res));
router.put('/suppliers/:supplierUuid',    (req, res) => purchasingController.updateSupplier(req, res));
router.delete('/suppliers/:supplierUuid', (req, res) => purchasingController.deleteSupplier(req, res));

// ── Purchase Orders ───────────────────────────────────────────────

router.get(
  '/purchase-orders',
  InputValidation.validate({
    query: {
      supplier_uuid: { type: 'string', required: false },
      status:        { type: 'string', required: false },
      start_date:    { type: 'string', required: false },
      end_date:      { type: 'string', required: false },
      limit:         { type: 'integer', required: false },
      offset:        { type: 'integer', required: false },
    },
  }),
  (req, res) => purchasingController.listPurchaseOrders(req, res),
);

router.post(
  '/purchase-orders',
  InputValidation.validate({
    body: {
      supplier_uuid:  { type: 'string', required: true, maxLength: 36 },
      warehouse_uuid: { type: 'string', required: true, maxLength: 36 },
      purchase_date:  { type: 'string', required: false },
    },
  }),
  (req, res) => purchasingController.createPurchaseOrder(req, res),
);

router.get('/purchase-orders/:poUuid', (req, res) => purchasingController.getPurchaseOrder(req, res));
// Edit a pending order (nothing received, paid or credited); the approval rule is checked again.
router.put('/purchase-orders/:poUuid', (req, res) => purchasingController.updatePurchaseOrder(req, res));
router.post('/purchase-orders/:poUuid/apply-advance', (req, res) => purchasingController.applyAdvance(req, res));

router.patch(
  '/purchase-orders/:poUuid/status',
  InputValidation.validate({
    body: { status: { type: 'string', required: true, maxLength: 20 } },
  }),
  (req, res) => purchasingController.updatePurchaseOrderStatus(req, res),
);

router.post(
  '/purchase-orders/:poUuid/receive',
  (req, res) => purchasingController.receiveGoods(req, res),
);

router.get('/purchase-orders/:poUuid/payments', (req, res) => purchasingController.listOrderPayments(req, res));

router.post(
  '/purchase-orders/:poUuid/payments',
  InputValidation.validate({
    body: {
      amount: { type: 'decimal', required: true, custom: (v) => (Number(v) > 0 ? true : 'amount ইতিবাচক সংখ্যা হতে হবে') },
      method: { type: 'string', required: true, maxLength: 30 },
    },
  }),
  (req, res) => purchasingController.payPurchaseOrder(req, res),
);

// ── Requisitions and goods received notes ─────────────────────────

router.get('/requisitions', (req, res) => purchasingController.listRequisitions(req, res));
router.post('/requisitions', (req, res) => purchasingController.createRequisition(req, res));
router.get('/requisitions/:requisitionUuid', (req, res) => purchasingController.getRequisition(req, res));
router.post('/requisitions/:requisitionUuid/approve', (req, res) => purchasingController.decideRequisition(req, res, 'approved'));
router.post('/requisitions/:requisitionUuid/reject', (req, res) => purchasingController.decideRequisition(req, res, 'rejected'));
router.post('/requisitions/:requisitionUuid/cancel', (req, res) => purchasingController.decideRequisition(req, res, 'cancelled'));
router.post('/requisitions/:requisitionUuid/convert', (req, res) => purchasingController.convertRequisition(req, res));

router.get('/goods-receipts', (req, res) => purchasingController.listGoodsReceipts(req, res));
router.get('/goods-receipts/:grnUuid', (req, res) => purchasingController.getGoodsReceipt(req, res));

// ── Purchase Returns ──────────────────────────────────────────────

router.get(
  '/purchase-returns',
  InputValidation.validate({
    query: {
      supplier_uuid: { type: 'string',  required: false },
      status:        { type: 'string',  required: false },
      limit:         { type: 'integer', required: false },
      offset:        { type: 'integer', required: false },
    },
  }),
  (req, res) => purchasingController.listPurchaseReturns(req, res),
);

router.post(
  '/purchase-returns',
  InputValidation.validate({
    body: {
      po_uuid:     { type: 'string', required: true, maxLength: 36 },
      return_date: { type: 'string', required: false },
      reason:      { type: 'string', required: false, maxLength: 500 },
    },
  }),
  (req, res) => purchasingController.createPurchaseReturn(req, res),
);

// Phase 5 Item 6 Part 2: Debit Notes, Landed Costs & Product Price History
const purchaseExtraController = require('../controllers/purchaseExtraController');
router.get('/debit-notes', (req, res) => purchaseExtraController.listDebitNotes(req, res));
router.post('/debit-notes', (req, res) => purchaseExtraController.createDebitNote(req, res));
router.get('/purchase-orders/:poUuid/landed-costs', (req, res) => purchaseExtraController.listLandedCosts(req, res));
router.post('/purchase-orders/:poUuid/landed-costs', (req, res) => purchaseExtraController.addLandedCost(req, res));
router.get('/products/:productUuid/price-history', (req, res) => purchaseExtraController.getProductPriceHistory(req, res));
router.post('/debit-notes/:debitNoteUuid/cancel', (req, res) => purchaseExtraController.cancelDebitNote(req, res));
// Supplier bills: a checking record against an order
router.get('/bills', (req, res) => purchaseExtraController.listBills(req, res));
router.post('/bills', (req, res) => purchaseExtraController.createBill(req, res));
router.post('/bills/:billUuid/cancel', (req, res) => purchaseExtraController.cancelBill(req, res));

module.exports = router;

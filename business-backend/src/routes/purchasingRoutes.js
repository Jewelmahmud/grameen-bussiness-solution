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
 *
 * Purchase Orders:
 *   GET    /purchase-orders                      List POs
 *   POST   /purchase-orders                      Create PO
 *   GET    /purchase-orders/:poUuid              Get PO (with items)
 *   PATCH  /purchase-orders/:poUuid/status       Update PO status
 *   POST   /purchase-orders/:poUuid/receive      Goods receipt — updates stock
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

router.patch(
  '/purchase-orders/:poUuid/status',
  InputValidation.validate({
    body: { status: { type: 'string', required: true, maxLength: 20 } },
  }),
  (req, res) => purchasingController.updatePurchaseOrderStatus(req, res),
);

router.post(
  '/purchase-orders/:poUuid/receive',
  InputValidation.validate({
    body: { items: { type: 'string', required: true } },
  }),
  (req, res) => purchasingController.receiveGoods(req, res),
);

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

module.exports = router;

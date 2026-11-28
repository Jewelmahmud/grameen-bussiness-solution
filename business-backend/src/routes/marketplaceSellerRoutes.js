const express = require('express');
const router = express.Router();
const InputValidation = require('../middleware/inputValidation');
const MarketplaceSellerController = require('../controllers/marketplaceSellerController');
const MarketplaceOrderController = require('../controllers/marketplaceOrderController');
const kycDocuments = require('../controllers/kycDocumentController');
const { singleFile } = require('../middleware/singleFile');

router.use(InputValidation.sanitize());

router.get('/status', (req, res) => MarketplaceSellerController.getStatus(req, res));

router.patch(
  '/status',
  InputValidation.validate({
    body: {
      is_marketplace_enabled: { type: 'boolean', required: true },
    },
  }),
  (req, res) => MarketplaceSellerController.updateStatus(req, res),
);

router.get('/products', (req, res) => MarketplaceSellerController.listProducts(req, res));

router.post(
  '/products/bulk',
  (req, res) => MarketplaceSellerController.bulkUpdate(req, res),
);

router.patch(
  '/products/:productUuid',
  InputValidation.validate({
    params: { productUuid: { type: 'uuid' } },
  }),
  (req, res) => MarketplaceSellerController.updateProductListing(req, res),
);

router.get('/kyc', (req, res) => MarketplaceSellerController.getKyc(req, res));
router.put('/kyc', (req, res) => MarketplaceSellerController.submitKyc(req, res));

// Verification files (private storage): the shop's owner and platform admins only.
const { ownerOnly } = kycDocuments;
router.get('/kyc/documents', ownerOnly, kycDocuments.list);
router.post('/kyc/documents', ownerOnly, singleFile('file'), kycDocuments.upload);
router.get('/kyc/documents/:documentUuid/file', ownerOnly, kycDocuments.download);
router.delete('/kyc/documents/:documentUuid', ownerOnly, kycDocuments.remove);

router.get('/orders', (req, res) => MarketplaceOrderController.listSellerOrders(req, res));
router.patch(
  '/orders/:orderUuid/fulfillment',
  InputValidation.validate({ params: { orderUuid: { type: 'uuid' } } }),
  (req, res) => MarketplaceOrderController.updateSellerFulfillment(req, res),
);
router.post(
  '/orders/:orderUuid/return-decision',
  InputValidation.validate({ params: { orderUuid: { type: 'uuid' } } }),
  (req, res) => MarketplaceOrderController.decideSellerReturn(req, res),
);
router.get('/wallet', (req, res) => MarketplaceOrderController.getSellerWallet(req, res));

module.exports = router;

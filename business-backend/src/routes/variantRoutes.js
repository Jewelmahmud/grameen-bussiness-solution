const express = require('express');
const router = express.Router({ mergeParams: true });
const variantController = require('../controllers/variantController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * Variant Routes
 * Mounted under /api/v1/catalog/products/:productUuid/variants
 * and /api/v1/catalog/variation-templates
 *
 * Variants (per-product):
 *   GET    /                              List variants for a product
 *   POST   /                              Create variant
 *   GET    /:variantUuid                  Get variant
 *   PUT    /:variantUuid                  Update variant
 *   DELETE /:variantUuid                  Delete variant
 *
 * Variation Templates (business-type-specific):
 *   GET    /catalog/variation-templates   List templates for a business type
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get(
  '/',
  InputValidation.validate({
    query: { is_active: { type: 'string', required: false } },
  }),
  (req, res) => variantController.listVariants(req, res),
);

router.post(
  '/',
  InputValidation.validate({
    body: {
      variant_name:  { type: 'string',  required: true,  maxLength: 255 },
      sku:           { type: 'string',  required: true,  maxLength: 100 },
      selling_price: { type: 'decimal', required: true,
        custom: v => Number(v) > 0 ? true : 'selling_price শূন্যের বেশি হতে হবে' },
      cost_price:    { type: 'decimal', required: false },
      barcode:       { type: 'string',  required: false, maxLength: 100 },
    },
  }),
  (req, res) => variantController.createVariant(req, res),
);

router.get('/:variantUuid',    (req, res) => variantController.getVariant(req, res));
router.put('/:variantUuid',    (req, res) => variantController.updateVariant(req, res));
router.delete('/:variantUuid', (req, res) => variantController.deleteVariant(req, res));

module.exports = router;

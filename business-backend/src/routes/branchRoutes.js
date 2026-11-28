const express = require('express');
const router = express.Router();
const branchController = require('../controllers/branchController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * Branches of the active business. Base path: /api/v1/branches
 *   GET   /          { items }
 *   POST  /          { name, code?, address?, phone? } -> 201 (code BR-### when absent, duplicate = 409)
 *   PATCH /:branchUuid { name?, address?, phone?, is_active? } (the main branch cannot be switched off)
 */
router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get('/', (req, res) => branchController.list(req, res));

router.post(
  '/',
  InputValidation.validate({
    body: {
      name:    { type: 'string', required: true,  maxLength: 255 },
      code:    { type: 'string', required: false, maxLength: 50 },
      address: { type: 'string', required: false, maxLength: 1000 },
      phone:   { type: 'string', required: false, maxLength: 30 },
    },
  }),
  (req, res) => branchController.create(req, res),
);

router.patch(
  '/:branchUuid',
  InputValidation.validate({ params: { branchUuid: { type: 'uuid' } } }),
  (req, res) => branchController.update(req, res),
);

module.exports = router;

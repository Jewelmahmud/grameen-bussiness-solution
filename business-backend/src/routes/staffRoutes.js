const express = require('express');
const router = express.Router();
const staffController = require('../controllers/staffController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * The owner's staff screen. Base path: /api/v1/staff (owner / platform admin only)
 *   GET    /                 { items }
 *   POST   /lookup           { phone } -> { found, name?, phone? }
 *   POST   /                 { phone, role, business_uuid?, designation?, first_name?, last_name?, email?, password? } -> 201
 *   PATCH  /:memberUuid      { role?, business_uuid?, designation?, status? (active|suspended) }
 *   DELETE /:memberUuid      ends the membership (the GiLab account stays)
 */
router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get('/', (req, res) => staffController.list(req, res));
router.post('/lookup', (req, res) => staffController.lookup(req, res));
router.post('/', (req, res) => staffController.add(req, res));
router.patch(
  '/:memberUuid',
  InputValidation.validate({ params: { memberUuid: { type: 'uuid' } } }),
  (req, res) => staffController.update(req, res),
);
router.delete(
  '/:memberUuid',
  InputValidation.validate({ params: { memberUuid: { type: 'uuid' } } }),
  (req, res) => staffController.remove(req, res),
);

module.exports = router;

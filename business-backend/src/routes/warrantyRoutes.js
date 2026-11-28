const express = require('express');
const router = express.Router();
const warrantyController = require('../controllers/warrantyController');
const repairJobController = require('../controllers/repairJobController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * Warranty Routes - base path /api/v1/warranty (plan feature: serial_warranty)
 *
 * GET   /lookup?q=               find sold units by invoice, phone, serial or IMEI
 * GET   /                        list warranties (status, expiring_within_days)
 * GET   /claims                  list claims (status)
 * PATCH /claims/:claimUuid       move a claim (approved, in_progress, completed, rejected)
 * GET   /:warrantyUuid           one warranty with its claims
 * POST  /:warrantyUuid/claims    take an item in (new pending claim)
 */
router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get(
  '/lookup',
  InputValidation.validate({ query: { q: { type: 'string', required: true, minLength: 2, maxLength: 50 } } }),
  (req, res) => warrantyController.lookup(req, res),
);

router.get('/', (req, res) => warrantyController.list(req, res));

router.get('/claims', (req, res) => warrantyController.listClaims(req, res));

router.patch(
  '/claims/:claimUuid',
  InputValidation.validate({
    params: { claimUuid: { type: 'uuid', required: true } },
    body: {
      status: { type: 'string', required: true, maxLength: 20 },
      resolution_type: { type: 'string', required: false, maxLength: 20 },
      resolution_notes: { type: 'string', required: false, maxLength: 2000 },
    },
  }),
  (req, res) => warrantyController.updateClaim(req, res),
);

router.get('/jobs', (req, res) => repairJobController.list(req, res));
router.post('/jobs', (req, res) => repairJobController.create(req, res));
router.get(
  '/jobs/:jobUuid',
  InputValidation.validate({ params: { jobUuid: { type: 'uuid', required: true } } }),
  (req, res) => repairJobController.get(req, res),
);
router.patch(
  '/jobs/:jobUuid',
  InputValidation.validate({ params: { jobUuid: { type: 'uuid', required: true } } }),
  (req, res) => repairJobController.update(req, res),
);

router.get(
  '/:warrantyUuid',
  InputValidation.validate({ params: { warrantyUuid: { type: 'uuid', required: true } } }),
  (req, res) => warrantyController.get(req, res),
);

router.post(
  '/:warrantyUuid/claims',
  InputValidation.validate({
    params: { warrantyUuid: { type: 'uuid', required: true } },
    body: {
      issue_description: { type: 'string', required: true, minLength: 1, maxLength: 2000 },
      claim_type: { type: 'string', required: false, maxLength: 20 },
      notes: { type: 'string', required: false, maxLength: 1000 },
    },
  }),
  (req, res) => warrantyController.createClaim(req, res),
);

module.exports = router;

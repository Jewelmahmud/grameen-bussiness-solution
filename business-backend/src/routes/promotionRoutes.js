const express = require('express');
const router = express.Router();
const controller = require('../controllers/promotionController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get('/', (req, res) => controller.list(req, res));
router.post('/', (req, res) => controller.create(req, res));
router.post('/validate', (req, res) => controller.validate(req, res));

router.get('/loyalty/settings', (req, res) => controller.getLoyaltySettings(req, res));
router.put('/loyalty/settings', (req, res) => controller.saveLoyaltySettings(req, res));
router.get('/loyalty/customers/:customerUuid', (req, res) => controller.getCustomerLoyalty(req, res));
router.post('/loyalty/customers/:customerUuid/earn', (req, res) => controller.earn(req, res));
router.post('/loyalty/customers/:customerUuid/redeem', (req, res) => controller.redeem(req, res));
router.post('/loyalty/customers/:customerUuid/adjust', (req, res) => controller.adjust(req, res));

router.patch('/:promotionUuid', (req, res) => controller.update(req, res));

module.exports = router;

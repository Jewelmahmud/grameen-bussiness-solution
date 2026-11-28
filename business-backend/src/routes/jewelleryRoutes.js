const express = require('express');
const router = express.Router();
const jewelleryController = require('../controllers/jewelleryController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get('/rates', (req, res) => jewelleryController.listRates(req, res));
router.post('/rates', (req, res) => jewelleryController.upsertRate(req, res));
router.post('/calculate', (req, res) => jewelleryController.calculate(req, res));
router.get('/transactions', (req, res) => jewelleryController.listTransactions(req, res));
router.post('/transactions', (req, res) => jewelleryController.createTransaction(req, res));

module.exports = router;

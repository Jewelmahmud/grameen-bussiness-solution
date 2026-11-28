const express = require('express');
const router = express.Router();
const fcommerceController = require('../controllers/fcommerceController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get('/orders', (req, res) => fcommerceController.listOrders(req, res));
router.post('/orders', (req, res) => fcommerceController.createOrder(req, res));
router.patch('/orders/:orderUuid/status', (req, res) => fcommerceController.updateStatus(req, res));
router.patch('/orders/:orderUuid/courier', (req, res) => fcommerceController.assignCourier(req, res));

module.exports = router;

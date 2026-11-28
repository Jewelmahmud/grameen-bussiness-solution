const express = require('express');
const router = express.Router();
const distributionController = require('../controllers/distributionController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get('/territories', (req, res) => distributionController.listTerritories(req, res));
router.post('/territories', (req, res) => distributionController.createTerritory(req, res));
router.get('/reps', (req, res) => distributionController.listReps(req, res));
router.post('/reps', (req, res) => distributionController.createRep(req, res));
router.get('/dealers', (req, res) => distributionController.listDealers(req, res));
router.post('/dealers', (req, res) => distributionController.createDealer(req, res));
router.get('/orders', (req, res) => distributionController.listOrders(req, res));
router.post('/orders', (req, res) => distributionController.createOrder(req, res));
router.post('/collections', (req, res) => distributionController.createCollection(req, res));

module.exports = router;

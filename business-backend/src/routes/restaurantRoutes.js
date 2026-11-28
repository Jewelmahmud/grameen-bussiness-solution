const express = require('express');
const router = express.Router();
const restaurantController = require('../controllers/restaurantController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get('/tables', (req, res) => restaurantController.listTables(req, res));
router.post('/tables', (req, res) => restaurantController.createTable(req, res));
router.patch('/tables/:tableUuid', (req, res) => restaurantController.updateTable(req, res));

router.get('/kots', (req, res) => restaurantController.listKots(req, res));
router.post('/kots', (req, res) => restaurantController.createKot(req, res));
router.patch('/kots/:kotUuid/status', (req, res) => restaurantController.updateKotStatus(req, res));

router.get('/recipes', (req, res) => restaurantController.listRecipes(req, res));
router.post('/recipes', (req, res) => restaurantController.upsertRecipe(req, res));

router.get('/wastage', (req, res) => restaurantController.listWastage(req, res));
router.post('/wastage', (req, res) => restaurantController.logWastage(req, res));

module.exports = router;

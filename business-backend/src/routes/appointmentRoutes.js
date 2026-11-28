const express = require('express');
const router = express.Router();
const appointmentController = require('../controllers/appointmentController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

router.get('/bookings', (req, res) => appointmentController.listBookings(req, res));
router.post('/bookings', (req, res) => appointmentController.createBooking(req, res));
router.patch('/bookings/:bookingUuid/status', (req, res) => appointmentController.updateStatus(req, res));

module.exports = router;

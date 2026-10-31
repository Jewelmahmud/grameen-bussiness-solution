const express = require('express');
const router = express.Router();
const logisticsController = require('../controllers/logisticsController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * Logistics Routes
 * Base path: /api/v1/logistics
 *
 * Courier configs:
 *   GET  /couriers                       List configured couriers
 *   PUT  /couriers/:courier              Save courier API credentials
 *
 * Delivery orders:
 *   GET  /delivery-orders                List delivery orders
 *   POST /delivery-orders                Create delivery order (pending)
 *   GET  /delivery-orders/:deliveryUuid  Get delivery order
 *   POST /delivery-orders/:deliveryUuid/ship   Ship via courier API
 *   GET  /delivery-orders/:deliveryUuid/track  Live tracking from courier
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

// ── Courier configs ───────────────────────────────────────────────────────────

router.get('/couriers', (req, res) => logisticsController.listCourierConfigs(req, res));

router.put(
  '/couriers/:courier',
  InputValidation.validate({
    params: {
      courier: { type: 'string', required: true,
        custom: v => ['steadfast','pathao','grameen_delivery'].includes(v) ? true : 'কুরিয়ার steadfast, pathao বা grameen_delivery হতে হবে' },
    },
    body: { config: { type: 'string', required: true } },
  }),
  (req, res) => logisticsController.saveCourierConfig(req, res),
);

// ── Delivery orders ───────────────────────────────────────────────────────────

router.get(
  '/delivery-orders',
  InputValidation.validate({
    query: {
      courier:    { type: 'string',  required: false },
      status:     { type: 'string',  required: false },
      order_uuid: { type: 'uuid',    required: false },
      limit:      { type: 'integer', required: false },
      offset:     { type: 'integer', required: false },
    },
  }),
  (req, res) => logisticsController.listDeliveryOrders(req, res),
);

router.post(
  '/delivery-orders',
  InputValidation.validate({
    body: {
      recipient_name:    { type: 'string',  required: true,  maxLength: 255 },
      recipient_phone:   { type: 'string',  required: true,  maxLength: 20 },
      recipient_address: { type: 'string',  required: true,  maxLength: 500 },
      courier:           { type: 'string',  required: false, maxLength: 50 },
      order_uuid:        { type: 'uuid',    required: false },
      cod_amount:        { type: 'decimal', required: false },
      notes:             { type: 'string',  required: false, maxLength: 1000 },
    },
  }),
  (req, res) => logisticsController.createDeliveryOrder(req, res),
);

router.get('/delivery-orders/:deliveryUuid', (req, res) => logisticsController.getDeliveryOrder(req, res));

router.post('/delivery-orders/:deliveryUuid/ship', (req, res) => logisticsController.shipOrder(req, res));

router.get('/delivery-orders/:deliveryUuid/track', (req, res) => logisticsController.trackOrder(req, res));

module.exports = router;

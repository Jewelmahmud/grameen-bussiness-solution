const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notificationController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * Notification Routes
 * Base path: /api/v1/notifications
 *
 * FCM Config:
 *   GET  /config                   Check if FCM is configured
 *   PUT  /config                   Save FCM server key
 *
 * Device Tokens:
 *   POST   /devices/register       Register a device FCM token
 *   DELETE /devices/unregister     Unregister a device token
 *
 * Notifications:
 *   GET    /                       List notifications for current user
 *   PATCH  /read-all               Mark all as read
 *   PATCH  /:notificationUuid/read Mark one as read
 *
 * Send (admin/system):
 *   POST   /send                   Send push notification
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

// ── FCM Config ────────────────────────────────────────────────────────────────

router.get('/config', (req, res) => notificationController.getFCMConfig(req, res));

router.put(
  '/config',
  InputValidation.validate({ body: { server_key: { type: 'string', required: true, maxLength: 255 } } }),
  (req, res) => notificationController.saveFCMConfig(req, res),
);

// ── Device Tokens ─────────────────────────────────────────────────────────────

router.post(
  '/devices/register',
  InputValidation.validate({
    body: {
      fcm_token: { type: 'string', required: true, maxLength: 512 },
      platform:  { type: 'string', required: false,
        custom: v => !v || ['android','ios','web'].includes(v) ? true : 'platform must be android, ios or web' },
    },
  }),
  (req, res) => notificationController.registerDevice(req, res),
);

router.delete(
  '/devices/unregister',
  InputValidation.validate({ body: { fcm_token: { type: 'string', required: true } } }),
  (req, res) => notificationController.unregisterDevice(req, res),
);

// ── Notifications ─────────────────────────────────────────────────────────────

router.get(
  '/',
  InputValidation.validate({
    query: {
      is_read: { type: 'string',  required: false },
      limit:   { type: 'integer', required: false },
      offset:  { type: 'integer', required: false },
    },
  }),
  (req, res) => notificationController.listNotifications(req, res),
);

router.patch('/read-all', (req, res) => notificationController.markAllAsRead(req, res));
router.patch('/:notificationUuid/read', (req, res) => notificationController.markAsRead(req, res));

// ── Send ──────────────────────────────────────────────────────────────────────

router.post(
  '/send',
  InputValidation.validate({
    body: {
      title:     { type: 'string', required: true, maxLength: 255 },
      body:      { type: 'string', required: true, maxLength: 1000 },
      user_uuid: { type: 'uuid',   required: false },
      type:      { type: 'string', required: false, maxLength: 50 },
    },
  }),
  (req, res) => notificationController.sendNotification(req, res),
);

module.exports = router;

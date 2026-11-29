const express = require('express');
const daraz = require('../controllers/darazController');
const { ownerOnly } = require('../controllers/kycDocumentController');
const { requireFeature } = require('../middleware/entitlements');

/**
 * The shop's Daraz seller connection. Base path: /api/v1/daraz (owner / platform admin only)
 *   GET    /status             { enabled, allowed, termsVersion, connection, warehouses }
 *   POST   /connect/start      { terms_version } -> { authorizeUrl }
 *   POST   /connect/complete   { code, state } -> the connection
 *   PATCH  /settings           { warehouse_uuid, stock_buffer } -> the connection
 *   DELETE /connection         { disconnected: true }
 *
 * connect and settings need the `daraz` plan feature and a switched on, complete setup.
 * GET /status and DELETE /connection need neither, so a vendor whose plan lapsed, or who is on a server with
 * Daraz switched off, can still see the connection and end it.
 */
const router = express.Router();
const planGate = requireFeature('daraz');

router.get('/status', ownerOnly, daraz.status);
router.post('/connect/start', planGate, ownerOnly, daraz.startConnect);
router.post('/connect/complete', planGate, ownerOnly, daraz.completeConnect);
router.patch('/settings', planGate, ownerOnly, daraz.updateSettings);
router.delete('/connection', ownerOnly, daraz.disconnect);

module.exports = router;

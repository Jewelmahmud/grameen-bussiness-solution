/**
 * Header bell (Phase 5 S7). Base path: /api/v1/alerts
 *   GET /   Live alerts of the active business, limited to what the caller's role and plan may read.
 */
const express = require('express');
const alerts = require('../controllers/alertController');

const router = express.Router();

router.get('/', alerts.list);

module.exports = router;

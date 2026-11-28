/**
 * Approval queue (Phase 5 item 8 slice 2). Base path: /api/v1/approvals
 *   GET  /requests?status=                 Requests of the active business (staff: their own)
 *   POST /requests/:approvalUuid/approve   Owner, or a manager the rule allows
 *   POST /requests/:approvalUuid/reject
 *   GET  /rules                            Rules of the active business
 *   PUT  /rules/:kind                      purchase_order | stock_adjustment (owner only)
 */
const express = require('express');
const approvals = require('../controllers/approvalController');

const router = express.Router();

router.get('/requests', approvals.listRequests);
router.post('/requests/:approvalUuid/approve', approvals.decide('approved'));
router.post('/requests/:approvalUuid/reject', approvals.decide('rejected'));
router.get('/rules', approvals.listRules);
router.put('/rules/:kind', approvals.saveRule);

module.exports = router;

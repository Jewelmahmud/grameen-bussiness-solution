const express = require('express');
const router = express.Router();
const businessController = require('../controllers/businessController');
const ownerSummaryController = require('../controllers/ownerSummaryController');
const AuthMiddleware = require('../middleware/authMiddleware');
const Roles = require('../auth/roles');
const InputValidation = require('../middleware/inputValidation');

/**
 * Business Routes
 * Base path: /api/v1/business
 */

// Sanitize all inputs
router.use(InputValidation.sanitize());

// GET /api/v1/business/types
router.get('/types', (req, res) => businessController.getBusinessTypes(req, res));

// GET /api/v1/business/catalog - hierarchical list from JSON catalog
router.get('/catalog', (req, res) => businessController.getBusinessCatalog(req, res));

// Active business profile & branding (Phase 5 Item 10)
router.get('/profile', (req, res) => businessController.getProfile(req, res));
router.put(
  '/profile',
  AuthMiddleware.requireRoles([...Roles.TENANT_WRITE_ROLES, ...Roles.PLATFORM_ADMIN_ROLES]),
  (req, res) => businessController.updateProfile(req, res),
);

// GET /api/v1/business/summary?start_date&end_date - the owner's combined, read-only view of all their businesses
// (not under /businesses: those GETs are public marketplace routes). Owner / platform admin only.
router.get('/summary', (req, res) => ownerSummaryController.summary(req, res));

// The old /business/setup API (GET, PUT, POST, /setup/status) was removed on 2026-11-20;
// business setup goes through POST /api/v1/onboarding/business.

module.exports = router;


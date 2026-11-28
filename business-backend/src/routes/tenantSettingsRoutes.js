const express = require('express');
const router = express.Router();
const tenantSettingsController = require('../controllers/tenantSettingsController');
const TenantSettingsModel = require('../models/TenantSettingsModel');
const TenantContext = require('../utils/tenantContext');
const InputValidation = require('../middleware/inputValidation');
const AuthMiddleware = require('../middleware/authMiddleware');
const Roles = require('../auth/roles');
const SecurityUtils = require('../utils/security');

/**
 * Tenant Settings Routes (non-admin self-service)
 * Base path: /api/v1/tenant/settings
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

const TENANT_VENDOR_ROLES = Roles.TENANT_WRITE_ROLES;
const ADMIN_ROLES = Roles.PLATFORM_ADMIN_ROLES;
const FULL_ACCESS_ROLES = [...TENANT_VENDOR_ROLES, ...ADMIN_ROLES];

const optionalTenantInBodyValidation = InputValidation.validate({
  body: {
    tenantUuid: { type: 'uuid', required: false },
  },
});

function userHasRole(user, roleNames = []) {
  if (!user || !Array.isArray(user.roles)) return false;
  const normalized = roleNames.map((r) => String(r).toLowerCase());
  return user.roles.some((role) => {
    if (!role) return false;
    const candidates = [role.name, role.roleName, role.code, role.slug]
      .filter((v) => v !== undefined && v !== null)
      .map((v) => String(v).toLowerCase());
    return candidates.some((c) => normalized.includes(c));
  });
}

/**
 * Resolve tenantUuid for authenticated GET /api/v1/tenant/settings.
 * Allows omitting tenantUuid (derives from authenticated user), while
 * blocking non-admin callers from reading another tenant's settings.
 */
async function resolveTenantUuidForRead(req, res, next) {
  try {
    const explicit = req.query?.tenantUuid || req.body?.tenantUuid || null;
    if (explicit && !SecurityUtils.isValidUUID(explicit)) {
      return res.status(400).json({ success: false, message: 'tenantUuid must be a valid UUID' });
    }

    const isAdminLike = userHasRole(req.user, ADMIN_ROLES);
    if (isAdminLike && explicit) {
      req.params = req.params || {};
      req.params.tenantUuid = explicit;
      return next();
    }

    const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
    if (explicit && explicit !== tenantUuid) {
      return res.status(403).json({
        success: false,
        message: 'আপনি শুধুমাত্র নিজের টেন্যান্ট সেটিংস দেখতে পারবেন',
      });
    }

    req.params = req.params || {};
    req.params.tenantUuid = tenantUuid;
    return next();
  } catch (error) {
    const status = error.statusCode || 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'টেন্যান্ট যাচাই করতে ব্যর্থ',
    });
  }
}

/**
 * Resolve tenantUuid for write operations (POST, PUT, PATCH, DELETE).
 * Body may omit tenantUuid for non-admin owners (derived from auth user).
 */
async function resolveTenantUuid(req, res, next) {
  const explicit = req.body?.tenantUuid || req.query?.tenantUuid || null;
  if (explicit && !SecurityUtils.isValidUUID(explicit)) {
    return res.status(400).json({ success: false, message: 'tenantUuid must be a valid UUID' });
  }

  const user = req.user;
  if (!user) {
    return res.status(401).json({
      success: false,
      message: 'অনুমোদিত নয় - ব্যবহারকারী তথ্য পাওয়া যায়নি',
    });
  }

  const isAdminLike = userHasRole(user, ADMIN_ROLES);
  const isTenantVendor = userHasRole(user, TENANT_VENDOR_ROLES);

  if (isTenantVendor && !isAdminLike) {
    try {
      const ownTenantUuid = await TenantSettingsModel.getTenantUuidForUser(user.id);
      if (!ownTenantUuid) {
        return res.status(404).json({
          success: false,
          message: 'টেন্যান্ট পাওয়া যায়নি',
        });
      }
      if (explicit && explicit !== ownTenantUuid) {
        return res.status(403).json({
          success: false,
          message: 'আপনি শুধুমাত্র নিজের টেন্যান্ট সেটিংস দেখতে বা পরিবর্তন করতে পারবেন',
        });
      }
      req.params.tenantUuid = ownTenantUuid;
      return next();
    } catch (error) {
      console.error('[TenantSettings] resolveTenantUuid error:', error.message);
      return res.status(500).json({
        success: false,
        message: error.message || 'টেন্যান্ট যাচাই করার সময় ত্রুটি হয়েছে',
      });
    }
  }

  if (!explicit) {
    return res.status(400).json({
      success: false,
      message: 'tenantUuid is required for admin tenant settings operations',
    });
  }

  req.params.tenantUuid = explicit;
  return next();
}

// GET /api/v1/tenant/settings (authenticated owner/staff/admin; returns defaults when no row yet)
router.get(
  '/',
  resolveTenantUuidForRead,
  (req, res) => tenantSettingsController.getOwnOrDefaultSettings(req, res),
);

router.post(
  '/',
  AuthMiddleware.requireRoles(FULL_ACCESS_ROLES),
  optionalTenantInBodyValidation,
  resolveTenantUuid,
  (req, res) => tenantSettingsController.createTenantSettings(req, res),
);

router.put(
  '/',
  AuthMiddleware.requireRoles(FULL_ACCESS_ROLES),
  optionalTenantInBodyValidation,
  resolveTenantUuid,
  (req, res) => tenantSettingsController.upsertTenantSettings(req, res),
);

router.patch(
  '/',
  AuthMiddleware.requireRoles(FULL_ACCESS_ROLES),
  optionalTenantInBodyValidation,
  resolveTenantUuid,
  (req, res) => tenantSettingsController.upsertTenantSettings(req, res),
);

router.delete(
  '/',
  AuthMiddleware.requireRoles(FULL_ACCESS_ROLES),
  optionalTenantInBodyValidation,
  resolveTenantUuid,
  (req, res) => tenantSettingsController.deleteTenantSettings(req, res),
);

module.exports = router;


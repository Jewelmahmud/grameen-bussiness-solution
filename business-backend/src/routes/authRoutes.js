const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const AuthMiddleware = require('../middleware/authMiddleware');
const Roles = require('../auth/roles');
const TenantSettingsModel = require('../models/TenantSettingsModel');
const InputValidation = require('../middleware/inputValidation');
const {
  authLoginLimiter,
  authRegisterLimiter,
  authVerifyLimiter,
} = require('../middleware/rateLimit');

/**
 * Auth Routes
 * Base path: /api/v1/auth
 */

// Sanitize all inputs
router.use(InputValidation.sanitize());

// GET /api/v1/auth/me — current user profile for the provided Bearer token.
// req.user is populated by AuthMiddleware.attachUserFromToken (auth server /oauth/me
// with JWT fallbacks). Also returns the caller's tenant context when available.
router.get('/me', AuthMiddleware.requireAuth, async (req, res) => {
  try {
    const user = req.user;

    // Best-effort tenant context lookup (never fails the request)
    let tenantUuid = null;
    try {
      tenantUuid = await TenantSettingsModel.getTenantUuidForUser(user.id);
    } catch (tenantError) {
      console.warn('[Auth] /me tenant lookup failed:', tenantError.message);
    }

    return res.json({
      success: true,
      user,
      tenant_uuid: tenantUuid,
      message: 'ব্যবহারকারী তথ্য সফলভাবে লোড হয়েছে',
    });
  } catch (error) {
    console.error('[Auth] /me error:', error.message);
    return res.status(500).json({
      success: false,
      message: error.message || 'ব্যবহারকারী তথ্য লোড করতে ব্যর্থ',
    });
  }
});

// GET /api/v1/auth/config — debug: which auth server URL is in use
router.get(
  '/config',
  AuthMiddleware.requireRoles(Roles.PLATFORM_ADMIN_ROLES),
  (req, res) => authController.authConfig(req, res),
);

// GET /api/v1/auth/users — list users from auth server for GRAMEEN_BAZAAR_ID
// Query params forwarded: status, emailVerified, includeCompanies, page, search, limit
router.get(
  '/users',
  AuthMiddleware.requireRoles(Roles.PLATFORM_ADMIN_ROLES),
  InputValidation.validate({
    query: {
      status: { type: 'string', required: false },
      emailVerified: { type: 'boolean', required: false },
      includeCompanies: { type: 'boolean', required: false },
      page: { type: 'int', required: false },
      limit: { type: 'int', required: false },
      search: { type: 'string', required: false, maxLength: 255 },
    },
  }),
  (req, res) => authController.getUsers(req, res),
);

// POST /api/v1/auth/login  (email or phone; the controller requires one of them)
router.post('/login',
  authLoginLimiter,
  InputValidation.validate({
    body: {
      email: { type: 'email', required: false },
      phone: { type: 'phone', required: false },
      password: { type: 'string', required: true, minLength: 6 }
    }
  }),
  (req, res) => authController.login(req, res)
);

// POST /api/v1/auth/register
router.post('/register',
  authRegisterLimiter,
  InputValidation.validate({
    body: {
      firstName: { type: 'string', required: true, maxLength: 100 },
      lastName: { type: 'string', required: true, maxLength: 100 },
      email: { type: 'email', required: true },
      phone: { type: 'phone', required: true },
      password: { type: 'string', required: true, minLength: 8 },
      // Optional, forwarded to auth server
      applicationId: { type: 'uuid', required: false }
    }
  }),
  (req, res) => authController.register(req, res)
);

// POST /api/v1/auth/register/customer  (Grameen Bazaar shopper; /register above makes a vendor)
router.post('/register/customer',
  authRegisterLimiter,
  InputValidation.validate({
    body: {
      firstName: { type: 'string', required: true, maxLength: 100 },
      lastName: { type: 'string', required: true, maxLength: 100 },
      phone: { type: 'phone', required: true },
      email: { type: 'email', required: false },
      password: { type: 'string', required: true, minLength: 8 }
    }
  }),
  (req, res) => authController.registerCustomer(req, res)
);

// POST /api/v1/auth/refresh
router.post('/refresh',
  InputValidation.validate({
    body: {
      refreshToken: { type: 'string', required: true }
    }
  }),
  (req, res) => authController.refreshToken(req, res)
);

// POST /api/v1/auth/logout
router.post('/logout', (req, res) => authController.logout(req, res));

// POST /api/v1/auth/verify-email
router.post('/verify-email',
  authVerifyLimiter,
  InputValidation.validate({
    body: {
      token: { type: 'string', required: true }
    }
  }),
  (req, res) => authController.verifyEmail(req, res)
);

// POST /api/v1/auth/verify-phone
router.post('/verify-phone',
  authVerifyLimiter,
  InputValidation.validate({
    body: {
      phone: { type: 'string', required: true, minLength: 10 },
      code: { type: 'string', required: true }
    }
  }),
  (req, res) => authController.verifyPhone(req, res)
);

// POST /api/v1/auth/resend-verification
router.post('/resend-verification',
  authVerifyLimiter,
  InputValidation.validate({
    body: {
      type: {
        type: 'string',
        required: true,
        custom: (v) => {
          if (!['email', 'phone'].includes(v)) return 'type must be "email" or "phone"';
          return true;
        }
      },
      email: { type: 'email', required: false },
      phone: { type: 'phone', required: false }
    }
  }),
  (req, res) => authController.resendVerification(req, res)
);

module.exports = router;


const express = require('express');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');
const Roles = require('../auth/roles');
const Onboarding = require('../onboarding/onboardingService');

/**
 * Vendor onboarding (docs/onboarding-design.md).
 * POST /api/v1/onboarding/business — first business setup: tenant + business + warehouse + modules.
 */
const router = express.Router();

router.use(InputValidation.sanitize());

router.post(
  '/business',
  AuthMiddleware.requireRoles(Roles.TENANT_WRITE_ROLES),
  InputValidation.validate({
    body: {
      business_type_uuid: { type: 'uuid', required: true },
      business_name: { type: 'string', required: true, maxLength: 255 },
      business_name_en: { type: 'string', required: false, maxLength: 255 },
      name: { type: 'string', required: false, maxLength: 255 },
      code: { type: 'string', required: false, maxLength: 50 },
      phone: { type: 'string', required: true, maxLength: 20 },
      email: { type: 'string', required: false, maxLength: 255 },
      address: { type: 'string', required: false, maxLength: 1000 },
      country_code: { type: 'string', required: false, maxLength: 2 },
      postal_code: { type: 'string', required: false, maxLength: 20 },
      tin_number: { type: 'string', required: false, maxLength: 50 },
      trade_license: { type: 'string', required: false, maxLength: 100 },
      opening_time: { type: 'string', required: false, maxLength: 8 },
      closing_time: { type: 'string', required: false, maxLength: 8 },
      requested_plan_code: { type: 'string', required: false, maxLength: 50 },
    },
  }),
  async (req, res) => {
    try {
      const result = await Onboarding.setupBusiness({
        userId: req.user?.id,
        companyId: process.env.GRAMEEN_BAZAAR_ID,
        input: req.body || {},
        profile: req.user,
      });
      return res.status(result.created ? 201 : 200).json({ success: true, data: result });
    } catch (error) {
      if (error.statusCode && error.statusCode < 500) {
        return res.status(error.statusCode).json({ success: false, message: error.message });
      }
      console.error('[Onboarding] setup failed:', error.message);
      return res.status(500).json({ success: false, message: 'Business setup failed, please try again' });
    }
  },
);

module.exports = router;

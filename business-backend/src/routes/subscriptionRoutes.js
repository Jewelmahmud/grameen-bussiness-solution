const express = require('express');
const router = express.Router();
const SubscriptionPlanModel = require('../models/SubscriptionPlanModel');
const BusinessModel = require('../models/BusinessModel');
const TenantContext = require('../utils/tenantContext');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * Subscription Routes (frontend ModuleService contract)
 * Base path: /api/v1/subscription
 *
 * - GET  /plans    → same data as GET /subscription-plans (auth optional here)
 * - GET  /current  → the caller's tenant subscription plan
 * - POST /upgrade  → switch the tenant's plan ({ planId } = plan code or UUID)
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

// GET /api/v1/subscription/plans
router.get(
  '/plans',
  async (req, res) => {
    try {
      const plans = await SubscriptionPlanModel.getAll({ is_active: true });
      return res.json({ success: true, data: plans });
    } catch (error) {
      console.error('[Subscription] /plans error:', error.message);
      return res.status(500).json({ success: false, message: error.message || 'প্ল্যান লোড করতে ব্যর্থ' });
    }
  },
);

// GET /api/v1/subscription/current
router.get(
  '/current',
  async (req, res) => {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });

      const pool = require('../config/database');
      const tenantRes = await pool.query(
        `SELECT t.tenant_uuid, t.subscription_plan, t.subscription_status,
                t.subscription_amount, t.subscription_currency_code,
                t.subscription_start_date, t.subscription_end_date,
                p.name AS plan_name, p.name_en AS plan_name_en, p.features, p.plan_uuid
         FROM core.tenants t
         LEFT JOIN core.subscription_plans p ON p.code = t.subscription_plan
         WHERE t.tenant_uuid = $1
         LIMIT 1`,
        [tenantUuid],
      );

      const tenant = tenantRes.rows[0];
      if (!tenant) {
        return res.status(404).json({ success: false, message: 'টেন্যান্ট পাওয়া যায়নি' });
      }

      return res.json({
        success: true,
        data: {
          tenant_uuid: tenant.tenant_uuid,
          plan_uuid: tenant.plan_uuid || null,
          plan: tenant.subscription_plan,
          plan_name: tenant.plan_name || tenant.subscription_plan,
          plan_name_en: tenant.plan_name_en || null,
          features: tenant.features || null,
          status: tenant.subscription_status,
          amount: Number(tenant.subscription_amount) || 0,
          currency_code: tenant.subscription_currency_code,
          start_date: tenant.subscription_start_date,
          end_date: tenant.subscription_end_date,
        },
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'সাবস্ক্রিপশন লোড করতে ব্যর্থ');
    }
  },
);

// POST /api/v1/subscription/upgrade { planId }
router.post(
  '/upgrade',
  InputValidation.validate({
    body: { planId: { type: 'string', required: true, maxLength: 100 } },
  }),
  async (req, res) => {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const planId = String(req.body.planId);

      let plan = null;
      if (require('../utils/security').isValidUUID(planId)) {
        plan = await SubscriptionPlanModel.getByUuid(planId);
      }
      if (!plan) {
        plan = await SubscriptionPlanModel.getByCode(planId);
      }
      if (!plan) {
        return res.status(404).json({ success: false, message: `প্ল্যান পাওয়া যায়নি: ${req.body.planId}` });
      }

      await BusinessModel.updateSubscriptionPlan(tenantUuid, plan.code);

      return res.json({
        success: true,
        data: {
          tenant_uuid: tenantUuid,
          plan: plan.code,
          plan_name: plan.name,
          amount: Number(plan.subscription_amount) || 0,
        },
        message: 'সাবস্ক্রিপশন প্ল্যান পরিবর্তিত হয়েছে',
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'সাবস্ক্রিপশন পরিবর্তন করতে ব্যর্থ');
    }
  },
);

module.exports = router;

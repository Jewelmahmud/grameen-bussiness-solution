const express = require('express');
const router = express.Router();
const SubscriptionPlanModel = require('../models/SubscriptionPlanModel');
const BusinessModel = require('../models/BusinessModel');
const PlanModel = require('../models/PlanModel');
const SubscriptionLifecycleModel = require('../models/SubscriptionLifecycleModel');
const SubscriptionInvoiceModel = require('../models/SubscriptionInvoiceModel');
const TenantContext = require('../utils/tenantContext');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');
const { evaluateSubscriptionState, planSwitchQuote } = require('../billing/billingRules');

const BILLING_PERIODS = ['monthly', 'annual'];

/**
 * Subscription Routes
 * Base path: /api/v1/subscription
 *
 * - GET  /plans     -> active plans
 * - GET  /current   -> caller's tenant subscription plan & lifecycle status
 * - GET  /quote     -> server-computed unused-days credit & net payable preview
 * - POST /trial     -> start one-time 14-day trial (owner-only)
 * - POST /upgrade   -> switch plan (free or credit-covered instant switch; 402 if payment required)
 * - GET  /invoices  -> caller's tenant subscription invoice history (owner-only)
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

function denyStaff(req, res) {
  if (req.member) {
    res.status(403).json({
      success: false,
      code: 'OWNER_ONLY',
      message: 'শুধুমাত্র ব্যবসার মালিক সাবস্ক্রিপশন পরিবর্তন বা বিল দেখতে পারবেন',
    });
    return true;
  }
  return false;
}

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
      const tenant = await SubscriptionLifecycleModel.getCurrentForTenant(tenantUuid);
      if (!tenant) {
        return res.status(404).json({ success: false, message: 'টেন্যান্ট পাওয়া যায়নি' });
      }

      const planCode = tenant.plan_code || null;
      const planAmount = tenant.plan_amount != null
        ? Number(tenant.plan_amount)
        : Number(tenant.subscription_amount || 0);
      const billingPeriod = tenant.billing_period || 'monthly';

      const lifecycle = evaluateSubscriptionState({
        planCode,
        planAmount,
        status: tenant.subscription_status || 'active',
        subscriptionEndDate: tenant.subscription_end_date,
        trialEndsAt: tenant.trial_ends_at,
        trialUsedAt: tenant.trial_used_at,
        graceEndsAt: tenant.grace_ends_at,
      });

      const currentAmount = billingPeriod === 'annual' && Number(tenant.plan_annual_amount) > 0
        ? Number(tenant.plan_annual_amount)
        : planAmount;

      return res.json({
        success: true,
        data: {
          tenant_uuid: tenant.tenant_uuid,
          plan_uuid: tenant.plan_uuid || null,
          plan: planCode,
          planCode,
          plan_name: tenant.plan_name || planCode || 'লিগ্যাসি',
          plan_name_en: tenant.plan_name_en || null,
          features: tenant.features || null,
          limits: tenant.limits || null,
          status: tenant.subscription_status,
          state: lifecycle.state,
          hasPaidAccess: lifecycle.hasPaidAccess,
          trialEligible: lifecycle.trialEligible,
          daysLeft: lifecycle.daysLeft,
          graceDaysLeft: lifecycle.graceDaysLeft,
          billingPeriod,
          amount: currentAmount,
          currency_code: tenant.subscription_currency_code || 'BDT',
          start_date: tenant.subscription_start_date,
          end_date: lifecycle.endDate,
          trialEndsAt: lifecycle.trialEndsAt,
          graceEndsAt: lifecycle.graceEndsAt,
          requestedPlanCode: tenant.requested_plan_code || null,
        },
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'সাবস্ক্রিপশন লোড করতে ব্যর্থ');
    }
  },
);

// GET /api/v1/subscription/quote?planCode=...&period=monthly|annual
router.get(
  '/quote',
  async (req, res) => {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const planCode = req.query.planCode || req.query.planId;
      if (!planCode) {
        return res.status(400).json({ success: false, message: 'প্ল্যান নির্বাচন করুন' });
      }
      const period = req.query.period || 'monthly';
      if (!BILLING_PERIODS.includes(period)) {
        return res.status(400).json({ success: false, message: 'বিলিং মেয়াদ সঠিক নয়' });
      }

      const targetPlan = await PlanModel.getByCode(String(planCode));
      if (!targetPlan) {
        return res.status(404).json({ success: false, message: 'প্ল্যান পাওয়া যায়নি' });
      }

      const currentTenant = await SubscriptionLifecycleModel.getCurrentForTenant(tenantUuid);
      const currentPlan = currentTenant?.plan_code
        ? (currentTenant.plan_code === targetPlan.code ? targetPlan : await PlanModel.getByCode(currentTenant.plan_code))
        : null;

      const quote = planSwitchQuote({
        currentTenant,
        currentPlan,
        targetPlan,
        targetPeriod: period,
      });

      return res.json({ success: true, data: quote });
    } catch (error) {
      return TenantContext.sendError(res, error, 'মূল্য হিসাব করতে ব্যর্থ');
    }
  },
);

// POST /api/v1/subscription/trial { planCode }
router.post(
  '/trial',
  InputValidation.validate({
    body: { planCode: { type: 'string', required: true, maxLength: 100 } },
  }),
  async (req, res) => {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      if (denyStaff(req, res)) return undefined;

      const planCode = String(req.body.planCode || '').trim();
      const targetPlan = await PlanModel.getByCode(planCode);
      if (!targetPlan) {
        return res.status(404).json({ success: false, message: 'প্ল্যান পাওয়া যায়নি' });
      }
      if (!(Number(targetPlan.subscription_amount) > 0)) {
        return res.status(400).json({ success: false, message: 'ফ্রি প্ল্যানে ট্রায়াল প্রয়োজন নেই' });
      }

      const currentTenant = await SubscriptionLifecycleModel.getCurrentForTenant(tenantUuid);
      if (currentTenant?.trial_used_at) {
        return res.status(409).json({ success: false, message: 'আপনি ইতিমধ্যে ফ্রি ট্রায়াল ব্যবহার করেছেন' });
      }
      if (currentTenant?.plan_code && currentTenant.plan_code !== 'vendor_free') {
        return res.status(409).json({ success: false, message: 'আপনি ইতিমধ্যে একটি পেইড প্ল্যানে আছেন' });
      }

      const started = await SubscriptionLifecycleModel.startTrial(tenantUuid, targetPlan.code);
      return res.json({
        success: true,
        data: {
          tenant_uuid: tenantUuid,
          planCode: targetPlan.code,
          status: 'trial',
          trialEndsAt: started.trial_ends_at,
          invoice: started.invoice || null,
        },
        message: '১৪ দিনের ফ্রি ট্রায়াল চালু হয়েছে',
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ফ্রি ট্রায়াল শুরু করতে ব্যর্থ');
    }
  },
);

// GET /api/v1/subscription/invoices
router.get(
  '/invoices',
  async (req, res) => {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      if (denyStaff(req, res)) return undefined;

      const items = await SubscriptionInvoiceModel.listByTenant(tenantUuid, { limit: req.query.limit });
      return res.json({ success: true, data: { items } });
    } catch (error) {
      return TenantContext.sendError(res, error, 'সাবস্ক্রিপশন ইনভয়েস লোড করতে ব্যর্থ');
    }
  },
);

// POST /api/v1/subscription/upgrade { planId, period? }
router.post(
  '/upgrade',
  InputValidation.validate({
    body: {
      planId: { type: 'string', required: true, maxLength: 100 },
      period: { type: 'string', required: false, maxLength: 20 },
    },
  }),
  async (req, res) => {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      if (denyStaff(req, res)) return undefined;

      const plan = await PlanModel.getByCode(String(req.body.planId));
      if (!plan) {
        return res.status(404).json({ success: false, message: 'প্ল্যান পাওয়া যায়নি' });
      }

      const period = req.body.period || 'monthly';
      if (!BILLING_PERIODS.includes(period)) {
        return res.status(400).json({ success: false, message: 'বিলিং মেয়াদ সঠিক নয়' });
      }

      // Free plan switch preserves exact existing contract.
      if (!(Number(plan.subscription_amount) > 0)) {
        await BusinessModel.updateSubscriptionPlan(tenantUuid, plan.code);
        return res.json({
          success: true,
          data: {
            tenant_uuid: tenantUuid,
            plan: plan.code,
            plan_name: plan.name,
            amount: 0,
          },
          message: 'সাবস্ক্রিপশন প্ল্যান পরিবর্তিত হয়েছে',
        });
      }

      // Check whether unused-days credit covers the entire target period.
      const currentTenant = await SubscriptionLifecycleModel.getCurrentForTenant(tenantUuid);
      if (currentTenant && currentTenant.plan_code) {
        const currentPlan = currentTenant.plan_code === plan.code
          ? plan
          : await PlanModel.getByCode(currentTenant.plan_code);
        const quote = planSwitchQuote({
          currentTenant,
          currentPlan,
          targetPlan: plan,
          targetPeriod: period,
        });
        if (quote.instantSwitch && quote.netPayable === 0) {
          const switched = await SubscriptionLifecycleModel.applyCreditCoveredSwitch(
            tenantUuid,
            plan.code,
            period,
            quote,
          );
          return res.json({
            success: true,
            data: {
              tenant_uuid: tenantUuid,
              plan: plan.code,
              plan_name: plan.name,
              billingPeriod: period,
              creditApplied: quote.creditAmount,
              amount: 0,
              invoice: switched.invoice || null,
            },
            message: 'অব্যবহৃত দিনের ক্রেডিট দিয়ে প্ল্যান পরিবর্তিত হয়েছে',
          });
        }
      }

      // Paid plans require verified payment via SSLCommerz (POST /payment/initiate -> IPN).
      return res.status(402).json({
        success: false,
        code: 'PAYMENT_REQUIRED',
        planCode: plan.code,
        message: 'এই প্ল্যানের জন্য পেমেন্ট প্রয়োজন',
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'সাবস্ক্রিপশন পরিবর্তন করতে ব্যর্থ');
    }
  },
);

module.exports = router;

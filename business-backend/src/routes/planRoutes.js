const express = require('express');
const PlanModel = require('../models/PlanModel');
const IndustryModel = require('../models/IndustryModel');
const SecurityUtils = require('../utils/security');
const TenantContext = require('../utils/tenantContext');
const AuthMiddleware = require('../middleware/authMiddleware');
const Roles = require('../auth/roles');
const { loadEntitlements } = require('../middleware/entitlements');
const { entitlementsFromPlan } = require('../plans/entitlements');
const { permissionsOf } = require('../auth/permissions');

const router = express.Router();

const toPublicPlan = (row, industry = null, packPrice = null) => {
  const business = industry
    ? { featureMode: 'packs', subIndustryId: industry.subIndustryId, packIds: industry.packIds }
    : undefined;
  const e = entitlementsFromPlan(row, business);
  const monthly = (Number(row.subscription_amount) || 0) + (packPrice ? Number(packPrice.monthly) || 0 : 0);
  const annual = (Number(row.annual_amount) || 0) + (packPrice ? Number(packPrice.annual) || 0 : 0);
  const out = {
    code: row.code,
    name: row.name,
    nameEn: row.name_en,
    audience: row.audience,
    monthly,
    annual,
    free: !(monthly > 0),
    popular: Boolean(row.is_popular),
    features: e.features,
    limits: e.limits,
  };
  if (e.industry) {
    out.industry = { subIndustryId: e.industry.subIndustryId, packs: e.industry.packs };
  }
  return out;
};

// GET /api/v1/plans (public) - pricing page and registration plan picker
router.get('/plans', async (req, res) => {
  try {
    const businessTypeUuid = req.query.business_type_uuid || null;
    let industry = null;
    let packPrices = {};
    if (businessTypeUuid) {
      if (!SecurityUtils.isValidUUID(String(businessTypeUuid))) {
        return res.status(400).json({ success: false, message: 'অবৈধ ব্যবসার ধরন আইডি' });
      }
      industry = await IndustryModel.getTypeIndustry(businessTypeUuid);
      if (!industry) {
        return res.status(404).json({ success: false, message: 'ব্যবসার ধরন পাওয়া যায়নি' });
      }
      packPrices = await IndustryModel.getPackPrices(industry.packIds);
    }
    const plans = await PlanModel.listActive();
    return res.json({
      success: true,
      data: plans.map((row) => toPublicPlan(row, industry, packPrices[row.code] || null)),
    });
  } catch (error) {
    console.error('[Plans] list error:', error.message);
    return res.status(500).json({ success: false, message: 'প্ল্যান লোড করতে ব্যর্থ' });
  }
});

// GET /api/v1/me/entitlements - what the caller's tenant may use, and current usage
router.get('/me/entitlements', AuthMiddleware.requireAuth, async (req, res) => {
  try {
    // Platform admins pass every feature gate (requireFeature), so the UI must not lock anything for them.
    if (Roles.isPlatformAdmin(req.user)) {
      return res.json({ success: true, data: { ...entitlementsFromPlan(null), bypass: true, requestedPlanCode: null, usage: { products: null } } });
    }
    const entitlements = await loadEntitlements(req);
    const products = await PlanModel.countTenantProducts(req.tenantUuid);
    // Only a hint for the upgrade page: a failed lookup must not hide the plan itself.
    const requestedPlanCode = await PlanModel.getRequestedPlanCode(req.tenantUuid).catch((error) => {
      console.error('[Plans] requested plan lookup failed:', error.message);
      return null;
    });
    // Staff: role, scope and what the role may do (the owner has no member row: member = null)
    const member = req.member
      ? { role: req.member.role, businessUuid: req.member.business_uuid || null, permissions: permissionsOf(req.member.role) }
      : null;
    return res.json({ success: true, data: { ...entitlements, requestedPlanCode, usage: { products }, member } });
  } catch (error) {
    return TenantContext.sendError(res, error, 'প্ল্যানের তথ্য লোড করতে ব্যর্থ');
  }
});

module.exports = router;

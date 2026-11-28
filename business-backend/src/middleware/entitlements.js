const PlanModel = require('../models/PlanModel');
const BusinessIndustryModel = require('../models/BusinessIndustryModel');
const { requestedBusiness } = require('../utils/businessScope');
const TenantContext = require('../utils/tenantContext');
const Roles = require('../auth/roles');
const {
  entitlementsFromPlan, billingStateFromPlan, hasFeature, limitOf, withinLimit,
} = require('../plans/entitlements');

/** Tenant + entitlements for this request (cached on req). */
async function loadEntitlements(req) {
  if (req.entitlements) return req.entitlements;
  const tenantUuid = req.tenantUuid || (await TenantContext.resolve(req, { requireWrite: false })).tenantUuid;
  req.tenantUuid = tenantUuid;
  const plan = await PlanModel.getForTenant(tenantUuid);
  // The tier is per tenant, the packs per business: ask for the business of this request (a staff
  // member tied to one business works on theirs). A legacy tenant (no plan) has full access anyway.
  const business = plan
    ? await BusinessIndustryModel.forRequest(tenantUuid, requestedBusiness(req) || (req.member && req.member.business_uuid) || null)
    : null;
  req.entitlements = {
    ...entitlementsFromPlan(plan, business),
    billing: billingStateFromPlan(plan),
  };
  return req.entitlements;
}

/** Blocks the request unless the tenant's plan includes `feature`. Platform admins are not gated. */
function requireFeature(feature) {
  return async (req, res, next) => {
    if (Roles.isPlatformAdmin(req.user)) return next();
    try {
      const entitlements = await loadEntitlements(req);
      if (hasFeature(entitlements, feature)) return next();
      return res.status(403).json({
        success: false,
        code: 'PLAN_FEATURE_REQUIRED',
        feature,
        planCode: entitlements.planCode,
        message: 'আপনার বর্তমান প্ল্যানে এই সুবিধা নেই। প্ল্যান আপগ্রেড করুন।',
      });
    } catch (error) {
      return TenantContext.sendError(res, error);
    }
  };
}

/** Feature chosen per request, e.g. finance: halkhata vs accounting. */
function requireFeatureBy(pickFeature) {
  return (req, res, next) => requireFeature(pickFeature(req))(req, res, next);
}

/**
 * Blocks creating one more `limitKey` item when the plan's limit is reached.
 * `count(tenantUuid)` returns how many the tenant has now.
 */
function enforceLimit(limitKey, count) {
  return async (req, res, next) => {
    if (Roles.isPlatformAdmin(req.user)) return next();
    try {
      const entitlements = await loadEntitlements(req);
      const max = limitOf(entitlements, limitKey);
      if (max === null) return next();
      const current = await count(req.tenantUuid);
      if (withinLimit(entitlements, limitKey, current)) return next();
      return res.status(403).json({
        success: false,
        code: 'PLAN_LIMIT_REACHED',
        limit: limitKey,
        max,
        current,
        planCode: entitlements.planCode,
        message: 'আপনার প্ল্যানের সীমা পূর্ণ হয়েছে। আরও যোগ করতে প্ল্যান আপগ্রেড করুন।',
      });
    } catch (error) {
      return TenantContext.sendError(res, error);
    }
  };
}

module.exports = {
  loadEntitlements, requireFeature, requireFeatureBy, enforceLimit,
};

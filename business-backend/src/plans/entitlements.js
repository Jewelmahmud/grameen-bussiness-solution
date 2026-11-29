/**
 * What a tenant's subscription plan allows: feature switches and numeric limits.
 * Plans live in core.subscription_plans (features JSONB array, limits JSONB object);
 * a tenant points at one through core.tenants.plan_code.
 * Since Phase 3 a business may be limited further to core + its capability packs (./packs.js).
 */
const { CORE_FEATURES, featuresOfPacks } = require('./packs');
const { evaluateSubscriptionState } = require('../billing/billingRules');

const FEATURES = Object.freeze([
  'marketplace', // sell on Grameen Bazaar
  'pos', // desktop / web point of sale
  'inventory',
  'sales',
  'purchasing',
  'customers',
  'khata', // customer dues (halkhata)
  'reports',
  'accounting', // ledger, journal, VAT
  'multi_branch',
  'warehouses',
  'batch_expiry',
  'serial_warranty', // IMEI / serial numbers and warranty
  'stock_transfer',
  'hr',
  'payroll',
  'courier', // Pathao / Steadfast integration
  'promotions', // Campaigns, coupons, vouchers & loyalty
  'restaurant', // Restaurant tables, KOT, recipes & wastage
  'distribution', // Distribution territories, reps, dealers & collections
  'precious_metals', // Jewellery gold rates, karat pricing & old-gold exchange
  'appointments', // Appointment bookings & live queue
  'recurring_billing', // Recurring plans, subscriptions & invoices
  'custom_receipt',
  'sms',
  'daraz', // Sell on Daraz from the ERP (paid plans)
]);

const LIMITS = Object.freeze(['products', 'users', 'businesses', 'warehouses', 'pos_terminals', 'sms_per_month']);

const FREE_EXPIRED_LIMITS = Object.freeze({
  products: 100,
  users: 1,
  businesses: 1,
  warehouses: 0,
  pos_terminals: 0,
  sms_per_month: 0,
});

/**
 * Tenants created before plans existed have no plan_code. They keep full access
 * until an admin or a payment assigns them a plan, so nobody loses access by surprise.
 */
const LEGACY_ENTITLEMENTS = Object.freeze({
  planCode: null,
  legacy: true,
  free: false,
  features: [...FEATURES],
  limits: Object.freeze(Object.fromEntries(LIMITS.map((k) => [k, null]))),
});

const parseJson = (value, fallback) => {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch (e) { return fallback; }
  }
  return value;
};

/** Computes live billing lifecycle state for a tenant plan row (or null for legacy). */
function billingStateFromPlan(plan) {
  if (!plan) {
    return {
      state: 'legacy',
      hasPaidAccess: true,
      trialEligible: false,
      daysLeft: null,
      graceDaysLeft: 0,
      graceEndsAt: null,
      trialEndsAt: null,
      endDate: null,
      billingPeriod: 'monthly',
    };
  }
  return {
    ...evaluateSubscriptionState({
      planCode: plan.code,
      planAmount: plan.subscription_amount,
      status: plan.subscription_status || 'active',
      subscriptionEndDate: plan.subscription_end_date || null,
      trialEndsAt: plan.trial_ends_at || null,
      trialUsedAt: plan.trial_used_at || null,
      graceEndsAt: plan.grace_ends_at || null,
    }),
    billingPeriod: plan.billing_period || 'monthly',
  };
}

/**
 * What a business may use. The plan is the size tier (a ceiling). A business with
 * featureMode 'packs' (every business created after Phase 3) gets only tier ∩ (core + its packs);
 * any other business, and any business without taxonomy data, gets the plan's features exactly
 * as before (ADR-013: existing businesses keep identical features).
 * Expired/suspended paid plans drop to marketplace-only features until renewed.
 * @param {object|null} plan row of core.subscription_plans, null = legacy tenant
 * @param {{featureMode: string, subIndustryId: string|null, packIds: string[]|null}} [business]
 */
function entitlementsFromPlan(plan, business) {
  if (!plan) return LEGACY_ENTITLEMENTS;
  const features = parseJson(plan.features, []);
  const limits = parseJson(plan.limits, {});
  const isPaidPlan = Number(plan.subscription_amount) > 0;
  const billing = billingStateFromPlan(plan);
  const paidExpired = isPaidPlan && !billing.hasPaidAccess;

  const result = {
    planCode: plan.code,
    legacy: false,
    free: !isPaidPlan || paidExpired,
    features: paidExpired
      ? ['marketplace']
      : (Array.isArray(features) ? features : []).filter((f) => FEATURES.includes(f)),
    limits: paidExpired
      ? { ...FREE_EXPIRED_LIMITS }
      : Object.fromEntries(LIMITS.map((k) => [k, limits[k] === undefined ? null : limits[k]])),
  };
  const usesPacks = business && business.featureMode === 'packs' && Array.isArray(business.packIds) && business.subIndustryId;
  if (!usesPacks) return result;
  const allowed = new Set([...CORE_FEATURES, ...featuresOfPacks(business.packIds)]);
  result.features = result.features.filter((f) => allowed.has(f));
  result.industry = { featureMode: 'packs', subIndustryId: business.subIndustryId, packs: [...business.packIds] };
  return result;
}

const hasFeature = (entitlements, feature) => entitlements.features.includes(feature);

/** null = unlimited */
const limitOf = (entitlements, key) => {
  const value = entitlements.limits[key];
  return value === undefined || value === null ? null : Number(value);
};

/** May one more be added when `current` already exist? */
const withinLimit = (entitlements, key, current) => {
  const limit = limitOf(entitlements, key);
  return limit === null || Number(current) < limit;
};

module.exports = {
  FEATURES, LIMITS, LEGACY_ENTITLEMENTS, entitlementsFromPlan, billingStateFromPlan, hasFeature, limitOf, withinLimit,
};

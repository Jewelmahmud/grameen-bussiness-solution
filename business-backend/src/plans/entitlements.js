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

/** The free plan, used when there is no plan row to read: a missing plan never opens anything. */
const NO_PLAN = Object.freeze({
  code: 'vendor_free',
  subscription_amount: '0',
  features: Object.freeze(['marketplace']),
  limits: FREE_EXPIRED_LIMITS,
});

/** Everything, without limits: platform admins only (they pass every feature gate). */
const UNLIMITED_ENTITLEMENTS = Object.freeze({
  planCode: null,
  free: false,
  features: Object.freeze([...FEATURES]),
  limits: Object.freeze(Object.fromEntries(LIMITS.map((k) => [k, null]))),
});

const parseJson = (value, fallback) => {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch (e) { return fallback; }
  }
  return value;
};

/** Computes live billing lifecycle state for a tenant plan row (no row: the free plan). */
function billingStateFromPlan(row) {
  const plan = row || NO_PLAN;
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
 * Narrows entitlements to core + the packs of the business. Without a business, or without taxonomy
 * data for it, they are returned unchanged.
 */
function narrowToBusiness(entitlements, business) {
  if (!business || !Array.isArray(business.packIds) || !business.subIndustryId) return entitlements;
  const allowed = new Set([...CORE_FEATURES, ...featuresOfPacks(business.packIds)]);
  return {
    ...entitlements,
    features: entitlements.features.filter((f) => allowed.has(f)),
    industry: { subIndustryId: business.subIndustryId, packs: [...business.packIds] },
  };
}

/**
 * What a business may use. The plan is the size tier (a ceiling) and the business type narrows it:
 * tier ∩ (core + the packs of the business). A business without taxonomy data gets the whole tier.
 * Expired/suspended paid plans drop to marketplace-only features until renewed.
 * @param {object|null} row row of core.subscription_plans; null counts as the free plan
 * @param {{subIndustryId: string|null, packIds: string[]|null}} [business]
 */
function entitlementsFromPlan(row, business) {
  const plan = row || NO_PLAN;
  const features = parseJson(plan.features, []);
  const limits = parseJson(plan.limits, {});
  const isPaidPlan = Number(plan.subscription_amount) > 0;
  const billing = billingStateFromPlan(plan);
  const paidExpired = isPaidPlan && !billing.hasPaidAccess;

  const result = {
    planCode: plan.code,
    free: !isPaidPlan || paidExpired,
    features: paidExpired
      ? ['marketplace']
      : (Array.isArray(features) ? features : []).filter((f) => FEATURES.includes(f)),
    limits: paidExpired
      ? { ...FREE_EXPIRED_LIMITS }
      : Object.fromEntries(LIMITS.map((k) => [k, limits[k] === undefined ? null : limits[k]])),
  };
  return narrowToBusiness(result, business);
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
  FEATURES, LIMITS, UNLIMITED_ENTITLEMENTS, entitlementsFromPlan, billingStateFromPlan, hasFeature, limitOf, withinLimit,
};

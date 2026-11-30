import { coreAllows, industryAllows, isPackMode } from './packs';

/**
 * Plan-based visibility of ERP screens. The backend enforces the same rules
 * (403 PLAN_FEATURE_REQUIRED); this only keeps the menu honest.
 */

/**
 * @param {object|null} entitlements from GET /me/entitlements (null = not loaded)
 * @param {string|string[]|null} feature one feature, any of several, or null (always allowed)
 */
export function planAllows(entitlements, feature) {
  if (!feature || !entitlements) return true;
  const wanted = Array.isArray(feature) ? feature : [feature];
  return wanted.some((f) => entitlements.features.includes(f));
}

/** Bangla names of plan features, for lock badges and the unlock page. */
export const FEATURE_LABELS = Object.freeze({
  pos: 'পিওএস',
  sales: 'বিক্রয়',
  purchasing: 'ক্রয়',
  customers: 'গ্রাহক',
  khata: 'হালখাতা',
  reports: 'রিপোর্ট ও বিশ্লেষণ',
  accounting: 'হিসাব',
  hr: 'এইচআর',
  payroll: 'বেতন',
  serial_warranty: 'ওয়ারেন্টি ও IMEI',
  inventory: 'স্টক',
  courier: 'কুরিয়ার',
  batch_expiry: 'ব্যাচ ও মেয়াদ',
  warehouses: 'গুদাম',
  stock_transfer: 'স্টক ট্রান্সফার',
  promotions: 'প্রোমোশন ও লয়ালটি',
  restaurant: 'রেস্তোরাঁ ও কিচেন',
  distribution: 'ডিস্ট্রিবিউশন ও ডিলার',
  precious_metals: 'স্বর্ণ ও অলংকার',
  appointments: 'অ্যাপয়েন্টমেন্ট ও সিরিয়াল',
  recurring_billing: 'রিকারিং বিলিং',
  daraz: 'Daraz বিক্রয়',
});

/** Features that have their own place in the ERP menu. */
export const MENU_FEATURES = Object.freeze([
  'inventory', 'pos', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'hr',
  'serial_warranty', 'promotions', 'restaurant', 'distribution', 'precious_metals', 'appointments',
  'recurring_billing', 'courier',
]);

/** Which Module Settings toggle governs each plan feature. */
export const FEATURE_TO_MODULE = Object.freeze({
  inventory: 'inventory',
  batch_expiry: 'inventory',
  warehouses: 'inventory',
  stock_transfer: 'inventory',
  pos: 'sales',
  sales: 'sales',
  promotions: 'sales',
  restaurant: 'sales',
  distribution: 'sales',
  precious_metals: 'sales',
  appointments: 'sales',
  recurring_billing: 'sales',
  courier: 'sales',
  purchasing: 'purchase',
  customers: 'crm',
  khata: 'halkhata',
  reports: 'reports',
  accounting: 'accounting',
  hr: 'hr',
  payroll: 'payroll',
  serial_warranty: 'sales',
});

/** Drop plan features whose business module is switched off in Module Settings. */
export function filterEnabledFeatures(features, isModuleEnabled) {
  const list = Array.isArray(features) ? features : [];
  if (typeof isModuleEnabled !== 'function') return list;
  return list.filter((f) => {
    const mod = FEATURE_TO_MODULE[f];
    return !mod || isModuleEnabled(mod);
  });
}

/**
 * Keeps every menu item; marks the ones the plan does not include with `locked: true`
 * (a group only when all its sub-items are locked). Unknown entitlements: unchanged.
 */
export function markMenuByPlan(items, entitlements) {
  if (!entitlements) return items;
  const mark = (item) => (planAllows(entitlements, item.feature) ? item : { ...item, locked: true });
  return items.map((item) => {
    if (!item.subItems) return mark(item);
    const subItems = item.subItems.map(mark);
    return subItems.every((s) => s.locked) ? { ...item, subItems, locked: true } : { ...item, subItems };
  });
}

/** Features from `features` inside the business's industry packs that the plan tier lacks ([] when unknown). */
export function lockedFeatures(entitlements, features) {
  if (!entitlements) return [];
  return features.filter((f) => industryAllows(entitlements, f) && !planAllows(entitlements, f));
}

/**
 * Removes menu items (and empty groups) outside the active business's capability packs.
 * Unchanged without an industry block (entitlements not loaded, platform admins).
 */
export function filterMenuByIndustry(items, entitlements) {
  if (!isPackMode(entitlements)) return items;
  return items
    .map((item) => (item.subItems
      ? { ...item, subItems: item.subItems.filter((sub) => industryAllows(entitlements, sub.feature)) }
      : item))
    .filter((item) => (item.subItems ? item.subItems.length > 0 : industryAllows(entitlements, item.feature)));
}

/**
 * Until the permissions are known ('loading' or 'error'), keeps only what every business has, so a
 * module of another business type is never shown. 'ready': unchanged.
 */
export function filterMenuByStatus(items, status) {
  if (status === 'ready') return items;
  return items
    .map((item) => (item.subItems
      ? { ...item, subItems: item.subItems.filter((sub) => coreAllows(sub.feature)) }
      : item))
    .filter((item) => (item.subItems ? item.subItems.length > 0 : coreAllows(item.feature)));
}

/** Applies industry pack visibility first, then marks tier-locked items. */
export function buildIndustryPlanMenu(items, entitlements) {
  return markMenuByPlan(filterMenuByIndustry(items, entitlements), entitlements);
}

const includes = (plan, feature) => Array.isArray(plan.planFeatures) && plan.planFeatures.includes(feature);

/** Cheapest plan (by monthly price) that includes `feature`, or null. */
export function cheapestPlanFor(plans, feature) {
  return (plans || [])
    .filter((p) => includes(p, feature))
    .reduce((best, p) => (!best || Number(p.monthly) < Number(best.monthly) ? p : best), null);
}

/** The plan picked at sign-up when it includes `feature`, otherwise the cheapest that does. */
export function pickUpgradePlan(plans, feature, requestedPlanCode) {
  const requested = (plans || []).find((p) => p.id === requestedPlanCode);
  if (requested && includes(requested, feature)) return requested;
  return cheapestPlanFor(plans, feature);
}

/** Removes menu items (and empty groups) the plan does not include. */
export function filterMenuByPlan(items, entitlements) {
  if (!entitlements) return items;
  return items
    .map((item) => (item.subItems
      ? { ...item, subItems: item.subItems.filter((sub) => planAllows(entitlements, sub.feature)) }
      : item))
    .filter((item) => (item.subItems ? item.subItems.length > 0 : planAllows(entitlements, item.feature)));
}

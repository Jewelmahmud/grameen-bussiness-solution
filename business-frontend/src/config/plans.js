/**
 * Subscription plans for the landing page pricing section and the registration plan picker.
 *
 * Prices, limits and feature switches come from the API (GET /api/v1/plans, core.subscription_plans).
 * This file only adds presentation (colour, button text, marketing bullets) and a fallback list
 * used until the API answers or when it cannot be reached.
 * `id` is the plan code that travels in `/register?plan=<id>` and localStorage `selectedPlan`.
 */
const PRESENTATION = {
  vendor_free: {
    color: '#4caf50',
    cta: 'ফ্রি অ্যাকাউন্ট খুলুন',
    features: [
      'গ্রামীণ বাজারে বিনামূল্যে বিক্রি',
      'সর্বোচ্চ ১০০টি পণ্য',
      '১টি দোকান, ১ জন ব্যবহারকারী',
      'যেকোনো সময় পেইড প্ল্যানে আপগ্রেড',
    ],
  },
  dokandar: {
    color: '#667eea',
    cta: 'দোকানদার প্ল্যান নিন',
    features: [
      '৩ জন কর্মী',
      '১,৫০০টি পণ্য ও ভ্যারিয়েশন',
      'অফলাইন ডেস্কটপ পিওএস',
      'থার্মাল প্রিন্টার ও ক্যাশ ড্রয়ার',
      'আনলিমিটেড বাকির খাতা',
      'মাসে ৫০টি SMS তাগাদা',
      'লাভ-ক্ষতি ও স্টক রিপোর্ট',
    ],
  },
  byabshayi: {
    color: '#ff9800',
    cta: 'ব্যবসায়ী প্ল্যান নিন',
    features: [
      '৩টি শাখা ও ২টি গুদাম',
      '১০ জন কর্মী, রোলভিত্তিক অনুমতি',
      'আনলিমিটেড পণ্য ও বারকোড',
      'ব্যাচ ও মেয়াদ ট্র্যাকিং',
      'IMEI / সিরিয়াল ও ওয়ারেন্টি',
      'পূর্ণ হিসাব: লেজার, ভ্যাট',
      'শাখার মধ্যে স্টক ট্রান্সফার',
    ],
  },
  enterprise: {
    color: '#9c27b0',
    cta: 'এন্টারপ্রাইজ শুরু করুন',
    features: [
      'আনলিমিটেড শাখা ও টার্মিনাল',
      'আনলিমিটেড কর্মী',
      'বেতন ও এইচআর',
      'কুরিয়ার API (পাঠাও, স্টেডফাস্ট)',
      'নিজস্ব লোগোসহ রসিদ',
      'মাসে ১,০০০টি SMS',
      'ডেডিকেটেড সাপোর্ট ও অন-সাইট ট্রেনিং',
    ],
  },
};

const DEFAULT_PRESENTATION = { color: '#607d8b', cta: 'প্ল্যান নিন', features: [] };

// Plan feature switches, same as migration 003 (used until GET /plans answers).
const FREE_FEATURES = ['marketplace'];
const DOKANDAR_FEATURES = [
  ...FREE_FEATURES, 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'sms',
  'promotions', 'restaurant', 'precious_metals', 'appointments', 'recurring_billing', 'daraz',
];
const BYABSHAYI_FEATURES = [
  ...DOKANDAR_FEATURES, 'accounting', 'multi_branch', 'warehouses', 'batch_expiry', 'serial_warranty',
  'stock_transfer', 'distribution',
];
const ENTERPRISE_FEATURES = [...BYABSHAYI_FEATURES, 'hr', 'payroll', 'courier', 'custom_receipt'];

/** Same values as backend migration 003_plans_entitlements.sql. */
export const FALLBACK_PLANS = [
  { id: 'vendor_free', name: 'গ্রামীণ ভেন্ডর', nameEn: 'Grameen Vendor', audience: 'গ্রামীণ বাজারে বিনামূল্যে বিক্রি করুন', monthly: 0, annual: 0, popular: false, limits: { products: 100, users: 1 }, planFeatures: FREE_FEATURES },
  { id: 'dokandar', name: 'দোকানদার', nameEn: 'Dokandar', audience: 'একটি শাখার খুচরা দোকানের জন্য', monthly: 499, annual: 4990, popular: true, limits: { products: 1500, users: 3 }, planFeatures: DOKANDAR_FEATURES },
  { id: 'byabshayi', name: 'ব্যবসায়ী', nameEn: 'Byabshayi', audience: 'সুপারশপ, ফার্মেসি ও পাইকারির জন্য', monthly: 1199, annual: 11990, popular: false, limits: { products: null, users: 10 }, planFeatures: BYABSHAYI_FEATURES },
  { id: 'enterprise', name: 'এন্টারপ্রাইজ', nameEn: 'Enterprise', audience: 'চেইন শপ ও ডিস্ট্রিবিউটরের জন্য', monthly: 2999, annual: 29990, popular: false, limits: { products: null, users: null }, planFeatures: ENTERPRISE_FEATURES },
].map((plan) => ({ ...plan, ...PRESENTATION[plan.id] }));

export const DEFAULT_PLAN_ID = 'vendor_free';

// Plan ids used by earlier landing pages and links.
const LEGACY_IDS = {
  free_starter: 'vendor_free',
  standard_dokan: 'dokandar',
  business_pro: 'byabshayi',
};

export const normalizePlanId = (id) => LEGACY_IDS[id] || id;

/** API plans ({ code, name, monthly, ... }) with this app's presentation. */
export function mergePlans(apiPlans) {
  if (!Array.isArray(apiPlans) || apiPlans.length === 0) return FALLBACK_PLANS;
  return apiPlans.map((p) => ({
    id: p.code,
    name: p.name,
    nameEn: p.nameEn,
    audience: p.audience,
    monthly: p.monthly,
    annual: p.annual,
    popular: p.popular,
    limits: p.limits,
    planFeatures: p.features,
    industry: p.industry || null,
    ...(PRESENTATION[p.code] || DEFAULT_PRESENTATION),
  }));
}

export const getPlanById = (plans, id) => {
  const wanted = normalizePlanId(id);
  return plans.find((plan) => plan.id === wanted) || plans[0];
};

// "৳০ / আজীবন ফ্রি" for free plans, "৳৪৯৯ / মাস" otherwise.
export const formatPlanPrice = (plan) =>
  plan.monthly > 0 ? `৳${Number(plan.monthly).toLocaleString('bn-BD')} / মাস` : '৳০ / আজীবন ফ্রি';

/** Price for a billing period: 'monthly' (৳৪৯৯ / মাস) or 'annual' (৳৪,৯৯০ / বছর). */
export const formatPlanPriceFor = (plan, period) => {
  if (period !== 'annual' || !(plan.monthly > 0)) return formatPlanPrice(plan);
  return `৳${Number(plan.annual).toLocaleString('bn-BD')} / বছর`;
};

/** Amount charged for a plan and period (0 when it cannot be paid for). */
export const planAmountFor = (plan, period) => {
  if (!plan || !(Number(plan.monthly) > 0)) return 0;
  return Number(period === 'annual' ? plan.annual : plan.monthly) || 0;
};

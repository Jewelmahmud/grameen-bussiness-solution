import { FALLBACK_PLANS, DEFAULT_PLAN_ID, normalizePlanId, mergePlans, getPlanById, formatPlanPrice, formatPlanPriceFor } from '../plans';

const API_PLANS = [
  { code: 'vendor_free', name: 'গ্রামীণ ভেন্ডর', nameEn: 'Grameen Vendor', audience: 'API audience', monthly: 0, annual: 0, free: true, popular: false, features: ['marketplace'], limits: { products: 100 } },
  { code: 'dokandar', name: 'দোকানদার', nameEn: 'Dokandar', audience: 'x', monthly: 549, annual: 5490, free: false, popular: true, features: ['pos'], limits: { products: 1500 } },
  { code: 'new_plan', name: 'নতুন', nameEn: 'New', audience: 'y', monthly: 99, annual: 990, free: false, popular: false, features: [], limits: {} },
];

describe('plans', () => {
  it('falls back to the four current plans, free vendor first', () => {
    expect(FALLBACK_PLANS.map((p) => p.id)).toEqual(['vendor_free', 'dokandar', 'byabshayi', 'enterprise']);
    expect(DEFAULT_PLAN_ID).toBe('vendor_free');
    expect(FALLBACK_PLANS.find((p) => p.id === 'dokandar')).toMatchObject({ monthly: 499, annual: 4990 });
  });

  it('offers Daraz selling on paid plans only', () => {
    const featuresOf = (id) => FALLBACK_PLANS.find((p) => p.id === id).planFeatures;
    ['dokandar', 'byabshayi', 'enterprise'].forEach((id) => expect(featuresOf(id)).toContain('daraz'));
    expect(featuresOf('vendor_free')).not.toContain('daraz');
  });

  it.each([
    ['free_starter', 'vendor_free'],
    ['standard_dokan', 'dokandar'],
    ['business_pro', 'byabshayi'],
    ['enterprise', 'enterprise'],
    ['dokandar', 'dokandar'],
  ])('keeps old links working: %s → %s', (oldId, id) => {
    expect(normalizePlanId(oldId)).toBe(id);
  });

  it('takes prices, limits and features from the API and presentation from the app', () => {
    const merged = mergePlans(API_PLANS);
    const dokandar = merged.find((p) => p.id === 'dokandar');
    expect(dokandar).toMatchObject({ monthly: 549, annual: 5490, popular: true, limits: { products: 1500 } });
    expect(dokandar.color).toBe(FALLBACK_PLANS.find((p) => p.id === 'dokandar').color);
    expect(dokandar.features.length).toBeGreaterThan(0); // marketing bullets
  });

  it('shows a plan the app does not know yet with a neutral style', () => {
    const plan = mergePlans(API_PLANS).find((p) => p.id === 'new_plan');
    expect(plan).toMatchObject({ name: 'নতুন', monthly: 99, color: expect.any(String), cta: expect.any(String) });
  });

  it('uses the fallback list when the API gives nothing', () => {
    expect(mergePlans([])).toBe(FALLBACK_PLANS);
    expect(mergePlans(null)).toBe(FALLBACK_PLANS);
  });

  it('finds a plan by (old or new) id, defaulting to the first', () => {
    expect(getPlanById(FALLBACK_PLANS, 'standard_dokan').id).toBe('dokandar');
    expect(getPlanById(FALLBACK_PLANS, 'nope').id).toBe('vendor_free');
  });

  it('formats prices', () => {
    expect(formatPlanPrice({ monthly: 0 })).toBe('৳০ / আজীবন ফ্রি');
    expect(formatPlanPrice({ monthly: 499 })).toBe('৳৪৯৯ / মাস');
  });
});

describe('formatPlanPriceFor', () => {
  it('shows the monthly or yearly price', () => {
    const plan = { monthly: 499, annual: 4990 };
    expect(formatPlanPriceFor(plan, 'monthly')).toBe('৳৪৯৯ / মাস');
    expect(formatPlanPriceFor(plan, 'annual')).toBe('৳৪,৯৯০ / বছর');
  });

  it('free plans are free whatever the period', () => {
    expect(formatPlanPriceFor({ monthly: 0, annual: 0 }, 'annual')).toBe('৳০ / আজীবন ফ্রি');
  });
});

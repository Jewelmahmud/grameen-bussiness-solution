const {
  FEATURES, UNLIMITED_ENTITLEMENTS, entitlementsFromPlan, hasFeature, limitOf, withinLimit,
} = require('../src/plans/entitlements');

const VENDOR_FREE = {
  code: 'vendor_free',
  subscription_amount: '0',
  features: ['marketplace'],
  limits: { products: 100, users: 1, businesses: 1, warehouses: 0, pos_terminals: 0, sms_per_month: 0 },
};
const ENTERPRISE = {
  code: 'enterprise',
  subscription_amount: '2999',
  features: [...FEATURES],
  limits: { products: null, users: null, businesses: null, warehouses: null, pos_terminals: null, sms_per_month: 1000 },
};

describe('entitlements', () => {
  it('knows every feature a plan can switch on', () => {
    expect(FEATURES).toEqual(expect.arrayContaining([
      'marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports',
      'accounting', 'multi_branch', 'warehouses', 'batch_expiry', 'serial_warranty', 'stock_transfer',
      'hr', 'payroll', 'courier', 'custom_receipt', 'sms',
    ]));
  });

  it('builds entitlements from a plan row', () => {
    expect(entitlementsFromPlan(VENDOR_FREE)).toEqual({
      planCode: 'vendor_free',
      free: true,
      features: ['marketplace'],
      limits: { products: 100, users: 1, businesses: 1, warehouses: 0, pos_terminals: 0, sms_per_month: 0 },
    });
  });

  it('ignores unknown feature codes stored on a plan', () => {
    expect(entitlementsFromPlan({ ...VENDOR_FREE, features: ['marketplace', 'teleport'] }).features).toEqual(['marketplace']);
  });

  it('accepts features stored as a JSON string', () => {
    expect(entitlementsFromPlan({ ...VENDOR_FREE, features: '["marketplace","pos"]' }).features).toEqual(['marketplace', 'pos']);
  });

  it('with no plan row gives the free plan, never more', () => {
    expect(entitlementsFromPlan(null)).toEqual(entitlementsFromPlan(VENDOR_FREE));
    expect(entitlementsFromPlan(undefined).features).toEqual(['marketplace']);
  });

  it('has an unrestricted set for platform admins only', () => {
    FEATURES.forEach((f) => expect(hasFeature(UNLIMITED_ENTITLEMENTS, f)).toBe(true));
    expect(limitOf(UNLIMITED_ENTITLEMENTS, 'products')).toBeNull();
    expect(UNLIMITED_ENTITLEMENTS).toMatchObject({ planCode: null, free: false });
    expect(Object.isFrozen(UNLIMITED_ENTITLEMENTS)).toBe(true);
  });

  it('a free vendor sells on the marketplace but has no POS or ERP modules', () => {
    const e = entitlementsFromPlan(VENDOR_FREE);
    expect(hasFeature(e, 'marketplace')).toBe(true);
    ['pos', 'inventory', 'accounting', 'hr', 'purchasing'].forEach((f) => expect(hasFeature(e, f)).toBe(false));
  });

  it('treats a missing limit or null as unlimited', () => {
    const e = entitlementsFromPlan(ENTERPRISE);
    expect(limitOf(e, 'products')).toBeNull();
    expect(limitOf(e, 'not_a_limit')).toBeNull();
    expect(withinLimit(e, 'products', 1e6)).toBe(true);
  });

  it('allows adding while the current count is below the limit', () => {
    const e = entitlementsFromPlan(VENDOR_FREE);
    expect(withinLimit(e, 'products', 99)).toBe(true);
    expect(withinLimit(e, 'products', 100)).toBe(false);
    expect(withinLimit(e, 'pos_terminals', 0)).toBe(false);
  });

  it('daraz comes with a paid plan in every industry, and stops when the plan expires', () => {
    const paid = { code: 'dokandar', features: ['marketplace', 'daraz'], limits: {}, subscription_amount: 499,
      subscription_status: 'active', subscription_end_date: '2099-01-01' };
    expect(hasFeature(entitlementsFromPlan(paid), 'daraz')).toBe(true);
    expect(hasFeature(entitlementsFromPlan(paid, { subIndustryId: 'x', packIds: [] }), 'daraz')).toBe(true);
    expect(hasFeature(entitlementsFromPlan({ ...paid, subscription_status: 'expired', subscription_end_date: '2000-01-01' }), 'daraz')).toBe(false);
  });

  it('daraz is not part of the free vendor plan', () => {
    expect(hasFeature(entitlementsFromPlan(VENDOR_FREE), 'daraz')).toBe(false);
  });
});

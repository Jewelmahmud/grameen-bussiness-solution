const {
  FEATURES, LIMITS, LEGACY_ENTITLEMENTS, entitlementsFromPlan, hasFeature,
} = require('../src/plans/entitlements');
const {
  CORE_FEATURES, PACK_FEATURES, CORE_MODULES, PACK_MODULES, featuresOfPacks, modulesForPacks,
} = require('../src/plans/packs');

// The four size tiers exactly as migration 003 seeds them.
const TIERS = {
  vendor_free: { code: 'vendor_free', subscription_amount: '0', features: ['marketplace'], limits: { products: 100, users: 1, businesses: 1, warehouses: 0, pos_terminals: 0, sms_per_month: 0 } },
  dokandar: { code: 'dokandar', subscription_amount: '499', features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'sms', 'promotions'], limits: { products: 1500, users: 3, businesses: 1, warehouses: 1, pos_terminals: 1, sms_per_month: 50 } },
  byabshayi: { code: 'byabshayi', subscription_amount: '1199', features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'sms', 'accounting', 'multi_branch', 'warehouses', 'batch_expiry', 'serial_warranty', 'stock_transfer', 'promotions'], limits: { products: null, users: 10, businesses: 3, warehouses: 2, pos_terminals: 3, sms_per_month: 200 } },
  enterprise: { code: 'enterprise', subscription_amount: '2999', features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'sms', 'accounting', 'multi_branch', 'warehouses', 'batch_expiry', 'serial_warranty', 'stock_transfer', 'hr', 'payroll', 'courier', 'custom_receipt', 'promotions'], limits: { products: null, users: null, businesses: null, warehouses: null, pos_terminals: null, sms_per_month: 1000 } },
};

const RETAIL = ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'promotions_loyalty', 'online_marketplace_channel'];
const PHARMACY = ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'];
const SUPERMARKET = [...RETAIL, 'batch_serial_expiry', 'distribution_dealer', 'hr_payroll_attendance'];

const packsBusiness = (packIds, subIndustryId = 'x') => ({ featureMode: 'packs', subIndustryId, packIds });

describe('feature registry', () => {
  it('every feature belongs to the core or to exactly one pack', () => {
    const packFeatures = Object.values(PACK_FEATURES).flat();
    expect(new Set(packFeatures).size).toBe(packFeatures.length);
    expect([...CORE_FEATURES, ...packFeatures].sort()).toEqual([...FEATURES].sort());
    CORE_FEATURES.forEach((f) => expect(packFeatures).not.toContain(f));
  });

  it('featuresOfPacks adds the keys of the packs, ignores unknown packs', () => {
    expect(featuresOfPacks(['pos_retail_operations', 'nope'])).toEqual(['pos']);
    expect(featuresOfPacks([])).toEqual([]);
  });

  it('starting modules: core set plus what the packs add, each id a known module', () => {
    expect(CORE_MODULES).toEqual(['inventory', 'sales', 'purchase', 'crm', 'halkhata', 'reports']);
    expect(modulesForPacks([])).toEqual(CORE_MODULES);
    expect(modulesForPacks(['distribution_dealer'])).toEqual(expect.arrayContaining(['accounting', 'accounts_payable', 'accounts_receivable', 'warehouse']));
    expect(Object.keys(PACK_MODULES).length).toBeGreaterThan(0);
  });
});

describe('entitlementsFromPlan without a packs business (identical to before)', () => {
  it.each(Object.keys(TIERS))('%s: same result with no business, a plan-mode business, or an empty business argument', (code) => {
    const base = entitlementsFromPlan(TIERS[code]);
    expect(entitlementsFromPlan(TIERS[code], null)).toEqual(base);
    expect(entitlementsFromPlan(TIERS[code], undefined)).toEqual(base);
    expect(entitlementsFromPlan(TIERS[code], { featureMode: 'plan', subIndustryId: 'pharmacy_medical_retail', packIds: PHARMACY })).toEqual(base);
    expect(base).not.toHaveProperty('industry');
    expect(base.features).toEqual(TIERS[code].features);
  });

  it('the legacy tenant (no plan) keeps full access with or without a business', () => {
    expect(entitlementsFromPlan(null)).toBe(LEGACY_ENTITLEMENTS);
    expect(entitlementsFromPlan(null, packsBusiness(PHARMACY))).toBe(LEGACY_ENTITLEMENTS);
    FEATURES.forEach((f) => expect(hasFeature(LEGACY_ENTITLEMENTS, f)).toBe(true));
  });

  it('a packs business with no taxonomy data (no pack ids, no sub-industry) falls back to the plan', () => {
    const base = entitlementsFromPlan(TIERS.byabshayi);
    expect(entitlementsFromPlan(TIERS.byabshayi, { featureMode: 'packs', subIndustryId: null, packIds: null })).toEqual(base);
  });
});

describe('entitlementsFromPlan for a packs business: tier limits core + packs', () => {
  it('a new pharmacy on Byabshayi gets the pharmacy feature set', () => {
    const e = entitlementsFromPlan(TIERS.byabshayi, packsBusiness(PHARMACY, 'pharmacy_medical_retail'));
    expect([...e.features].sort()).toEqual([
      'accounting', 'batch_expiry', 'customers', 'inventory', 'khata', 'marketplace', 'multi_branch', 'pos',
      'purchasing', 'reports', 'sales', 'sms', 'stock_transfer', 'warehouses',
    ]);
    expect(e.features).not.toContain('serial_warranty');
    expect(e.industry).toEqual({ featureMode: 'packs', subIndustryId: 'pharmacy_medical_retail', packs: PHARMACY });
  });

  it('a grocery of the same owner on the same tier gets the retail set', () => {
    const e = entitlementsFromPlan(TIERS.byabshayi, packsBusiness(RETAIL, 'retail_supermarkets_ecommerce'));
    expect(e.features).toEqual(expect.arrayContaining(['pos', 'warehouses', 'stock_transfer', 'accounting', 'promotions']));
    expect(e.features).not.toContain('batch_expiry');
    expect(e.features).not.toContain('serial_warranty');
  });

  it('pharmacy and grocery differ only by what their packs add', () => {
    const p = entitlementsFromPlan(TIERS.byabshayi, packsBusiness(PHARMACY));
    const g = entitlementsFromPlan(TIERS.byabshayi, packsBusiness(RETAIL));
    expect(p.features.filter((f) => !g.features.includes(f))).toEqual(['batch_expiry']);
    expect(g.features.filter((f) => !p.features.includes(f))).toEqual(['promotions']);
  });

  it('a supermarket gets hr and payroll only when the tier has them', () => {
    const ent = entitlementsFromPlan(TIERS.enterprise, packsBusiness(SUPERMARKET));
    expect(ent.features).toEqual(expect.arrayContaining(['hr', 'payroll', 'batch_expiry', 'courier']));
    const byab = entitlementsFromPlan(TIERS.byabshayi, packsBusiness(SUPERMARKET));
    expect(byab.features).not.toContain('hr');
  });

  it('the tier is a ceiling: Dokandar never gets what it does not include', () => {
    const e = entitlementsFromPlan(TIERS.dokandar, packsBusiness(SUPERMARKET));
    e.features.forEach((f) => expect(TIERS.dokandar.features).toContain(f));
    expect(e.features).not.toContain('accounting');
  });

  it('the free Grameen Vendor can still sell on the marketplace in every industry', () => {
    ['pharmacy_medical_retail', 'agriculture_farming_plantation'].forEach((sub) => {
      const e = entitlementsFromPlan(TIERS.vendor_free, packsBusiness(['agriculture_farm'], sub));
      expect(e.features).toEqual(['marketplace']);
    });
  });

  it('keeps the limits of the tier', () => {
    const e = entitlementsFromPlan(TIERS.byabshayi, packsBusiness(PHARMACY));
    expect(Object.keys(e.limits).sort()).toEqual([...LIMITS].sort());
    expect(e.limits.users).toBe(10);
  });
});

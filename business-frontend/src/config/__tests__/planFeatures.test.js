import { filterMenuByStatus,
  planAllows,
  filterMenuByPlan,
  filterMenuByIndustry,
  markMenuByPlan,
  lockedFeatures,
  filterEnabledFeatures,
  cheapestPlanFor,
  pickUpgradePlan,
  FEATURE_LABELS,
  MENU_FEATURES,
} from '../planFeatures';
import { FALLBACK_PLANS } from '../plans';

const FREE = { planCode: 'vendor_free', legacy: false, features: ['marketplace'] };
const DOKANDAR = { planCode: 'dokandar', legacy: false, features: ['marketplace', 'pos', 'sales', 'inventory', 'khata'] };

describe('planAllows', () => {
  it('allows everything while entitlements are unknown (the API still enforces)', () => {
    expect(planAllows(null, 'pos')).toBe(true);
  });

  it('has no exception for a tenant without a plan: only the listed features', () => {
    expect(planAllows({ legacy: true, features: [] }, 'hr')).toBe(false);
  });

  it('follows the plan features', () => {
    expect(planAllows(FREE, 'marketplace')).toBe(true);
    expect(planAllows(FREE, 'pos')).toBe(false);
  });

  it('items without a feature are always allowed', () => {
    expect(planAllows(FREE, null)).toBe(true);
  });
});

describe('filterMenuByPlan', () => {
  const items = [
    { text: 'Dashboard', feature: null },
    { text: 'Products', feature: ['inventory', 'marketplace'] },
    { text: 'POS', feature: 'pos' },
    { text: 'Transactions', hasSubMenu: true, subItems: [{ text: 'Sales', feature: 'sales' }, { text: 'Purchase', feature: 'purchasing' }] },
    { text: 'HR', feature: 'hr' },
  ];

  it('a free vendor keeps the dashboard and products only', () => {
    expect(filterMenuByPlan(items, FREE).map((i) => i.text)).toEqual(['Dashboard', 'Products']);
  });

  it('filters sub-menus and keeps the group when something is left', () => {
    const menu = filterMenuByPlan(items, DOKANDAR);
    expect(menu.map((i) => i.text)).toEqual(['Dashboard', 'Products', 'POS', 'Transactions']);
    expect(menu[3].subItems.map((i) => i.text)).toEqual(['Sales']);
  });

  it('leaves the menu unchanged while entitlements are loading', () => {
    expect(filterMenuByPlan(items, null)).toEqual(items);
  });
});

describe('markMenuByPlan', () => {
  const items = [
    { text: 'Dashboard', feature: null },
    { text: 'Products', feature: ['inventory', 'marketplace'] },
    { text: 'POS', feature: 'pos' },
    { text: 'Transactions', hasSubMenu: true, subItems: [{ text: 'Sales', feature: 'sales' }, { text: 'Purchase', feature: 'purchasing' }] },
    { text: 'HR', feature: 'hr' },
  ];

  it('keeps every item and locks what a free vendor lacks', () => {
    const menu = markMenuByPlan(items, FREE);
    expect(menu.map((i) => i.text)).toEqual(['Dashboard', 'Products', 'POS', 'Transactions', 'HR']);
    expect(menu.map((i) => !!i.locked)).toEqual([false, false, true, true, true]);
    expect(menu[3].subItems.map((s) => !!s.locked)).toEqual([true, true]);
  });

  it('a group with one allowed sub-item is not locked', () => {
    const menu = markMenuByPlan(items, DOKANDAR);
    expect(menu[3].locked).toBeFalsy();
    expect(menu[3].subItems.map((s) => !!s.locked)).toEqual([false, true]);
  });

  it('locks nothing while loading', () => {
    expect(markMenuByPlan(items, null)).toEqual(items);
  });
});

describe('lockedFeatures', () => {
  it('lists what the plan lacks', () => {
    expect(lockedFeatures(DOKANDAR, ['pos', 'hr', 'accounting'])).toEqual(['hr', 'accounting']);
    expect(lockedFeatures(null, ['hr'])).toEqual([]);
  });

  it('every menu feature has a Bangla label and includes inventory and Phase 7 packs', () => {
    ['inventory', 'restaurant', 'distribution', 'precious_metals', 'appointments', 'recurring_billing', 'courier'].forEach((f) => {
      expect(MENU_FEATURES).toContain(f);
    });
    MENU_FEATURES.forEach((f) => expect(FEATURE_LABELS[f]).toBeTruthy());
  });

  it('names Daraz but does not advertise it as a menu feature before go-live', () => {
    expect(FEATURE_LABELS.daraz).toBe('Daraz বিক্রয়');
    expect(MENU_FEATURES).not.toContain('daraz');
  });

  it('filterEnabledFeatures hides features whose module is switched off', () => {
    const enabled = new Set(['inventory', 'sales', 'purchase']);
    const isOn = (mod) => enabled.has(mod);
    expect(filterEnabledFeatures(['inventory', 'pos', 'hr', 'accounting', 'purchasing'], isOn))
      .toEqual(['inventory', 'pos', 'purchasing']);
    expect(filterEnabledFeatures(['hr', 'accounting'], null)).toEqual(['hr', 'accounting']);
  });
});

describe('cheapestPlanFor / pickUpgradePlan', () => {
  it('finds the cheapest plan with the feature from the fallback list', () => {
    expect(cheapestPlanFor(FALLBACK_PLANS, 'pos').id).toBe('dokandar');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'restaurant').id).toBe('dokandar');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'precious_metals').id).toBe('dokandar');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'appointments').id).toBe('dokandar');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'recurring_billing').id).toBe('dokandar');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'accounting').id).toBe('byabshayi');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'distribution').id).toBe('byabshayi');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'hr').id).toBe('enterprise');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'courier').id).toBe('enterprise');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'nope')).toBeNull();
  });

  it('prefers the plan asked for at sign-up when it has the feature', () => {
    expect(pickUpgradePlan(FALLBACK_PLANS, 'pos', 'byabshayi').id).toBe('byabshayi');
  });

  it('falls back to the cheapest when the requested plan lacks it or is unknown', () => {
    expect(pickUpgradePlan(FALLBACK_PLANS, 'accounting', 'dokandar').id).toBe('byabshayi');
    expect(pickUpgradePlan(FALLBACK_PLANS, 'pos', 'vendor_free').id).toBe('dokandar');
    expect(pickUpgradePlan(FALLBACK_PLANS, 'pos', 'gold')).toEqual(cheapestPlanFor(FALLBACK_PLANS, 'pos'));
    expect(pickUpgradePlan(FALLBACK_PLANS, 'pos', null).id).toBe('dokandar');
  });
});

describe('filterMenuByIndustry and pack-mode lockedFeatures', () => {
  const fullMenu = [
    { text: 'Dashboard', feature: null },
    { text: 'Products', feature: ['inventory', 'marketplace'] },
    { text: 'Stock', feature: 'inventory' },
    { text: 'POS', feature: 'pos' },
    {
      text: 'Transactions',
      hasSubMenu: true,
      subItems: [
        { text: 'Sales', feature: 'sales' },
        { text: 'Purchase', feature: 'purchasing' },
      ],
    },
    { text: 'Warranty', feature: 'serial_warranty' },
    { text: 'Contacts', feature: 'customers' },
    { text: 'Reports', feature: 'reports' },
    { text: 'Accounting', feature: 'accounting' },
    { text: 'HR', feature: 'hr' },
    { text: 'Halkhata', feature: 'khata' },
    { text: 'Settings', feature: null },
  ];

  const packBiz = (planCode, features, subIndustryId, packs) => ({
    planCode,
    legacy: false,
    features,
    industry: { featureMode: 'packs', subIndustryId, packs },
  });

  it('changes nothing without an industry block', () => {
    expect(filterMenuByIndustry(fullMenu, null)).toEqual(fullMenu);
    expect(filterMenuByIndustry(fullMenu, FREE)).toEqual(fullMenu);
    expect(filterMenuByIndustry(fullMenu, DOKANDAR)).toEqual(fullMenu);
  });

  it('Pharmacy on Byabshayi hides Warranty and HR while keeping retail + accounting', () => {
    const pharmacy = packBiz(
      'byabshayi',
      ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'warehouses', 'stock_transfer', 'batch_expiry'],
      'pharmacy_medical_retail',
      ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'],
    );
    expect(filterMenuByIndustry(fullMenu, pharmacy).map((i) => i.text)).toEqual([
      'Dashboard', 'Products', 'Stock', 'POS', 'Transactions', 'Contacts', 'Reports', 'Accounting', 'Halkhata', 'Settings',
    ]);
  });

  it('Grocery on Byabshayi hides Warranty and HR', () => {
    const grocery = packBiz(
      'byabshayi',
      ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'warehouses', 'stock_transfer'],
      'retail_supermarkets_ecommerce',
      ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'promotions_loyalty', 'online_marketplace_channel'],
    );
    expect(filterMenuByIndustry(fullMenu, grocery).map((i) => i.text)).toEqual([
      'Dashboard', 'Products', 'Stock', 'POS', 'Transactions', 'Contacts', 'Reports', 'Accounting', 'Halkhata', 'Settings',
    ]);
  });

  it('Mobile shop on Byabshayi keeps Warranty and hides HR', () => {
    const mobile = packBiz(
      'byabshayi',
      ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'warehouses', 'stock_transfer', 'batch_expiry', 'serial_warranty'],
      'electronics_technology_telecom_retail',
      ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry', 'warranty_repair_jobs'],
    );
    const names = filterMenuByIndustry(fullMenu, mobile).map((i) => i.text);
    expect(names).toContain('Warranty');
    expect(names).not.toContain('HR');
  });

  it('Supermarket on Byabshayi keeps HR in menu and marks it locked by tier', () => {
    const supermarket = packBiz(
      'byabshayi',
      ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'warehouses', 'stock_transfer', 'batch_expiry'],
      'retail_supermarkets_ecommerce',
      ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'promotions_loyalty', 'online_marketplace_channel', 'batch_serial_expiry', 'distribution_dealer', 'hr_payroll_attendance'],
    );
    const menu = markMenuByPlan(filterMenuByIndustry(fullMenu, supermarket), supermarket);
    const hrItem = menu.find((i) => i.text === 'HR');
    expect(hrItem).toBeDefined();
    expect(hrItem.locked).toBe(true);
  });

  it('Pharmacy on Dokandar hides HR/Warranty and marks Accounting locked; lockedFeatures excludes non-pack features', () => {
    const pharmacyDokandar = packBiz(
      'dokandar',
      ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports'],
      'pharmacy_medical_retail',
      ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'],
    );
    const menu = markMenuByPlan(filterMenuByIndustry(fullMenu, pharmacyDokandar), pharmacyDokandar);
    expect(menu.find((i) => i.text === 'HR')).toBeUndefined();
    expect(menu.find((i) => i.text === 'Warranty')).toBeUndefined();
    expect(menu.find((i) => i.text === 'Accounting')?.locked).toBe(true);
    expect(lockedFeatures(pharmacyDokandar, MENU_FEATURES)).toEqual(['accounting']);
  });

  it('drops a submenu group if all its sub-items are filtered out', () => {
    const groupOnly = [
      {
        text: 'ServiceExtras',
        hasSubMenu: true,
        subItems: [
          { text: 'Warranty', feature: 'serial_warranty' },
          { text: 'HR', feature: 'hr' },
        ],
      },
    ];
    const pharmacy = packBiz(
      'byabshayi',
      ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting'],
      'pharmacy_medical_retail',
      ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'],
    );
    expect(filterMenuByIndustry(groupOnly, pharmacy)).toEqual([]);
  });
});

describe('filterMenuByStatus', () => {
  const menu = [
    { text: 'home' },
    { text: 'pos', feature: 'pos' },
    { text: 'sales', feature: 'sales' },
    { text: 'products', feature: ['inventory', 'marketplace'] },
    { text: 'g', subItems: [{ text: 'r', feature: 'restaurant' }] },
    { text: 't', subItems: [{ text: 'r2', feature: 'restaurant' }, { text: 'buy', feature: 'purchasing' }] },
  ];

  it.each(['loading', 'error'])('while %s keeps only items without a feature or with a core one', (status) => {
    const out = filterMenuByStatus(menu, status);
    expect(out.map((i) => i.text)).toEqual(['home', 'sales', 'products', 't']);
    expect(out[3].subItems.map((s) => s.text)).toEqual(['buy']);
  });

  it('changes nothing once the permissions are known', () => {
    expect(filterMenuByStatus(menu, 'ready')).toBe(menu);
  });
});

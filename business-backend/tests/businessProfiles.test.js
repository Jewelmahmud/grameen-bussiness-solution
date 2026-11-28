const { modulesFor } = require('../src/modules/businessProfiles');
const { checkEnable } = require('../src/modules/moduleRules');
const { MODULE_ID_TO_CODE } = require('../src/modules/moduleCodes');
const { CORE_MODULES, PACK_MODULES } = require('../src/plans/packs');

const RETAIL = ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'promotions_loyalty', 'online_marketplace_channel'];

describe('modulesFor (sub-industry packs -> starting modules)', () => {
  it('retail keeps exactly the set the old retail profile had', () => {
    expect([...modulesFor('retail_supermarkets_ecommerce', RETAIL)].sort())
      .toEqual(['crm', 'halkhata', 'inventory', 'purchase', 'reports', 'sales']);
  });

  it('wholesale keeps exactly the set the old wholesale profile had', () => {
    expect([...modulesFor('wholesale_distribution_import_export', ['inventory_warehouse', 'procurement_supplier', 'distribution_dealer', 'fleet_delivery'])].sort())
      .toEqual(['accounting', 'accounts_payable', 'accounts_receivable', 'crm', 'halkhata', 'inventory', 'purchase', 'reports', 'sales', 'warehouse']);
  });

  it('a pack that needs people adds hr and payroll', () => {
    expect(modulesFor('restaurant_food_beverage', ['hr_payroll_attendance'])).toEqual(expect.arrayContaining(['hr', 'payroll']));
  });

  it('returns null (= every module, as before) for General, hidden sub-industries and unknown types', () => {
    expect(modulesFor('general_universal_erp', ['pos_retail_operations'])).toBeNull();
    expect(modulesFor('utilities_energy_services', [])).toBeNull();
    expect(modulesFor(null, null)).toBeNull();
    expect(modulesFor(undefined, undefined)).toBeNull();
  });
});

describe('every starting set is a valid module set', () => {
  const sets = {
    core: CORE_MODULES,
    ...Object.fromEntries(Object.keys(PACK_MODULES).map((p) => [p, modulesFor('x', [p])])),
    all: modulesFor('x', Object.keys(PACK_MODULES)),
  };

  it.each(Object.keys(sets))('%s: keeps inventory, only known modules, no module without what it needs', (name) => {
    const set = sets[name];
    expect(set).toContain('inventory');
    expect(set.every((id) => MODULE_ID_TO_CODE[id])).toBe(true);
    expect(new Set(set).size).toBe(set.length);
    set.forEach((id) => expect(checkEnable(id, set)).toEqual({ ok: true }));
  });
});

jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');
const { FEATURES, entitlementsFromPlan } = require('../src/plans/entitlements');
const { CORE_FEATURES } = require('../src/plans/packs');

const taxonomy = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'bangladesh_erp_industry_taxonomy.json'), 'utf8'));
const subs = taxonomy.industry_groups.flatMap((g) => g.sub_industries);

/** What a new business of this type starts with: the sub-industry defaults plus the type's own packs. */
function businessOf(typeName) {
  const sub = subs.find((s) => s.business_types.includes(typeName));
  if (!sub) throw new Error(`No such business type: ${typeName}`);
  const extra = (taxonomy.business_type_overrides || [])
    .filter((o) => o.business_type === typeName)
    .flatMap((o) => o.extra_capability_packs);
  return { subIndustryId: sub.id, packIds: [...new Set([...sub.default_capability_packs, ...extra])] };
}

const EVERYTHING = {
  code: 'all', subscription_amount: '1', features: [...FEATURES], limits: {},
  subscription_status: 'active', subscription_end_date: '2999-12-31',
};

const WAREHOUSE = ['pos', 'warehouses', 'stock_transfer'];
const CASES = [
  ['Retail pharmacies (medicine shops)', [...WAREHOUSE, 'batch_expiry']],
  ['Wholesale medicine businesses', [...WAREHOUSE, 'batch_expiry']],
  ['Electronics retailers', [...WAREHOUSE, 'serial_warranty']],
  ['Electrical equipment shops', [...WAREHOUSE, 'serial_warranty']],
  ['Mobile phone shops', [...WAREHOUSE, 'serial_warranty']],
  ['Hardware shops', WAREHOUSE],
  ['General stores', [...WAREHOUSE, 'promotions', 'courier']],
];

describe.each(CASES)('%s', (type, extra) => {
  const expected = [...CORE_FEATURES, ...extra].sort();

  it('a plan holding every feature is narrowed to the core and the modules of the type', () => {
    expect([...entitlementsFromPlan(EVERYTHING, businessOf(type)).features].sort()).toEqual(expected);
  });
});

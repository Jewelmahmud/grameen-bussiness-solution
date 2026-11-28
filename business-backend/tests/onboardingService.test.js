/**
 * Onboarding: one setup submit creates tenant + business + main warehouse + modules
 * in one transaction (owner decision 2026-11-20, docs/onboarding-design.md).
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');
const pool = require('../src/config/database');
const { fakeClient } = require('./helpers/fakeClient');
const Onboarding = require('../src/onboarding/onboardingService');

const USER = '11111111-2222-4333-8444-000000000001';
const COMPANY = '11111111-2222-4333-8444-000000000002';
const TYPE = '11111111-2222-4333-8444-000000000003';
const TENANT = '11111111-2222-4333-8444-000000000004';
const BIZ = '11111111-2222-4333-8444-000000000005';
const WH = '11111111-2222-4333-8444-000000000006';

const SCHEMA = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'sql', 'schema.sql'), 'utf8').replace(/\r\n/g, '\n');
const tableCols = (t) => SCHEMA.match(new RegExp(`CREATE TABLE ${t.replace('.', '\\.')} \\(([\\s\\S]*?)\\n\\);`))[1]
  .split('\n').map((l) => l.trim().match(/^([a-z_][a-z0-9_]*)\s+[A-Za-z]/)).filter(Boolean).map((m) => m[1]);
const insertCols = (sql) => sql.match(/INSERT INTO [\w.]+ \(([^)]*)\)/)[1].split(',').map((c) => c.trim());

const input = (over = {}) => ({
  business_type_uuid: TYPE,
  business_name: 'টেস্ট শপ',
  business_name_en: 'Test Shop',
  phone: '01712345678',
  email: 'shop@example.com',
  requested_plan_code: 'dokandar',
  ...over,
});

// A fresh account: user cached, nothing else exists yet.
const freshRules = (extra = []) => [
  ...extra,
  [/FROM business\.business_types/, [{ business_type_uuid: TYPE }]],
  [/FROM core\.subscription_plans/, [{ code: 'dokandar' }]],
  [/SELECT user_uuid FROM core\.user_cache/, [{ user_uuid: USER }]],
  [/INSERT INTO core\.tenants/, [{ tenant_uuid: TENANT, plan_code: 'vendor_free' }]],
  [/INSERT INTO business\.businesses/, [{ business_uuid: BIZ, business_type_uuid: TYPE }]],
  [/INSERT INTO inventory\.warehouses/, [{ warehouse_uuid: WH }]],
];

let client;
const run = (rules, over, extra = {}) => {
  client = fakeClient(rules);
  pool.connect.mockResolvedValue(client);
  return Onboarding.setupBusiness({ userId: USER, companyId: COMPANY, input: input(over), today: '2026-11-20', ...extra });
};

beforeEach(() => pool.connect.mockReset());

describe('Onboarding.setupBusiness — new account', () => {
  it('creates tenant on vendor_free with the requested plan, business, warehouse and all modules', async () => {
    const out = await run(freshRules());
    expect(out).toEqual({
      created: true, tenant_uuid: TENANT, business_uuid: BIZ, business_type_uuid: TYPE,
      warehouse_uuid: WH, plan_code: 'vendor_free',
    });

    const tenant = client.find(/INSERT INTO core\.tenants/)[0];
    const tCols = insertCols(tenant.sql);
    expect(tenant.params[tCols.indexOf('user_id')]).toBe(USER);
    expect(tenant.params[tCols.indexOf('company_id')]).toBe(COMPANY);
    expect(tenant.params[tCols.indexOf('requested_plan_code')]).toBe('dokandar');
    expect(tenant.params[tCols.indexOf('subscription_start_date')]).toBe('2026-11-20');
    expect(tenant.params[tCols.indexOf('plan_code')]).toBe('vendor_free');

    const biz = client.find(/INSERT INTO business\.businesses/)[0];
    const bCols = insertCols(biz.sql);
    expect(biz.params[bCols.indexOf('business_name_en')]).toBe('Test Shop');
    expect(biz.params[bCols.indexOf('tenant_uuid')]).toBe(TENANT);

    const wh = client.find(/INSERT INTO inventory\.warehouses/)[0];
    expect(wh.params[insertCols(wh.sql).indexOf('business_uuid')]).toBe(BIZ);

    expect(client.find(/INSERT INTO core\.tenant_modules[\s\S]*FROM core\.modules/)).toHaveLength(1);
  });

  describe('default modules by the sub-industry of the business type', () => {
    const modulesInsert = () => client.find(/INSERT INTO core\.tenant_modules[\s\S]*FROM core\.modules/)[0];
    const inSub = (sub, defaultPacks, extra = null) => freshRules([
      [/JOIN core\.legacy_business_type_map/, [{ sub_industry_id: sub, default_packs: defaultPacks, extra_packs: extra }]],
    ]);
    const RETAIL = ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'promotions_loyalty', 'online_marketplace_channel'];

    it('retail starts with the core set (what the old retail profile had)', async () => {
      await run(inSub('retail_supermarkets_ecommerce', RETAIL));
      expect([...modulesInsert().params[1]].sort()).toEqual(['ANT', 'CRM', 'HLK', 'INV', 'SAL', 'SAP']);
    });

    it('a restaurant adds hr and payroll through its hr pack', async () => {
      await run(inSub('restaurant_food_beverage', ['pos_retail_operations', 'hr_payroll_attendance']));
      expect([...modulesInsert().params[1]].sort()).toEqual(['ANT', 'CRM', 'HLK', 'HRM', 'INV', 'PRL', 'SAL', 'SAP']);
    });

    it('wholesale adds the accounts modules and warehouse through the distribution pack', async () => {
      await run(inSub('wholesale_distribution_import_export', ['inventory_warehouse', 'distribution_dealer']));
      expect([...modulesInsert().params[1]]).toEqual(expect.arrayContaining(['ACC', 'ACP', 'ACD', 'STM']));
    });

    it('the extra packs of the business type count too (a supermarket gets hr and payroll)', async () => {
      await run(inSub('retail_supermarkets_ecommerce', RETAIL, ['hr_payroll_attendance', 'distribution_dealer']));
      expect([...modulesInsert().params[1]]).toEqual(expect.arrayContaining(['HRM', 'PRL', 'ACC']));
    });

    it.each([
      ['General', 'general_universal_erp', ['pos_retail_operations']],
      ['a hidden (future) sub-industry', 'utilities_energy_services', []],
    ])('switches on every module for %s (as unmapped types always did)', async (_n, sub, packs) => {
      await run(inSub(sub, packs));
      expect(modulesInsert().params[1]).toBeNull();
    });

    it('switches on every module when the taxonomy tables hold nothing for the type', async () => {
      await run(freshRules());
      expect(modulesInsert().params[1]).toBeNull();
    });

    it('still records a row for every active module, so Module Settings can switch the rest on', async () => {
      await run(inSub('retail_supermarkets_ecommerce', RETAIL));
      expect(modulesInsert().sql).toMatch(/is_enabled/);
      expect(modulesInsert().sql).toMatch(/FROM core\.modules m WHERE m\.is_active = true/);
      expect(modulesInsert().sql).toMatch(/ON CONFLICT \(tenant_uuid, module_uuid\) DO NOTHING/);
    });
  });

  it('a new business gets its features from its packs (feature_mode packs)', async () => {
    await run(freshRules());
    const biz = client.find(/INSERT INTO business\.businesses/)[0];
    expect(biz.sql).toMatch(/feature_mode/);
    expect(biz.sql).toMatch(/'packs'/);
  });

  it('does it all in one transaction', async () => {
    await run(freshRules());
    const sqls = client.sqls();
    expect(sqls[0]).toBe('BEGIN');
    expect(sqls[sqls.length - 1]).toBe('COMMIT');
    expect(client.release).toHaveBeenCalled();
  });

  it('writes only real columns', async () => {
    await run(freshRules());
    [['core.tenants', /INSERT INTO core\.tenants/], ['business.businesses', /INSERT INTO business\.businesses/],
      ['inventory.warehouses', /INSERT INTO inventory\.warehouses/]].forEach(([table, re]) => {
      const cols = tableCols(table)
        .concat(table === 'core.tenants' ? ['plan_code', 'requested_plan_code'] : [])
        .concat(table === 'business.businesses' ? ['feature_mode'] : []); // added by migrations
      expect(insertCols(client.find(re)[0].sql).filter((c) => !cols.includes(c))).toEqual([]);
    });
  });

  it('caches the user first when login did not (tenants.user_id references user_cache)', async () => {
    await run(freshRules([[/SELECT user_uuid FROM core\.user_cache/, []]]));
    const sqls = client.sqls();
    const cache = sqls.findIndex((s) => /INSERT INTO core\.user_cache/.test(s));
    const tenant = sqls.findIndex((s) => /INSERT INTO core\.tenants/.test(s));
    expect(cache).toBeGreaterThan(-1);
    expect(cache).toBeLessThan(tenant);
  });

  it('rolls back and rethrows when a step fails', async () => {
    await expect(run(freshRules([[/INSERT INTO inventory\.warehouses/, new Error('boom')]]))).rejects.toThrow('boom');
    expect(client.sqls()).toContain('ROLLBACK');
    expect(client.sqls()).not.toContain('COMMIT');
  });
});

describe('Onboarding.setupBusiness — retry / existing account', () => {
  it('reuses an existing tenant and business and creates nothing', async () => {
    const out = await run([
      [/FROM business\.business_types/, [{ business_type_uuid: TYPE }]],
      [/FROM core\.subscription_plans/, [{ code: 'dokandar' }]],
      [/SELECT user_uuid FROM core\.user_cache/, [{ user_uuid: USER }]],
      [/FROM core\.tenants/, [{ tenant_uuid: TENANT, plan_code: null }]],
      [/FROM business\.businesses/, [{ business_uuid: BIZ, business_type_uuid: TYPE }]],
      [/FROM inventory\.warehouses/, [{ warehouse_uuid: WH }]],
    ]);
    expect(out).toMatchObject({ created: false, tenant_uuid: TENANT, business_uuid: BIZ, warehouse_uuid: WH });
    expect(client.find(/INSERT INTO (core\.tenants|business\.businesses|inventory\.warehouses)/)).toHaveLength(0);
  });

  it('existing tenant without a business gets one (old accounts)', async () => {
    const out = await run([
      [/FROM business\.business_types/, [{ business_type_uuid: TYPE }]],
      [/FROM core\.subscription_plans/, [{ code: 'dokandar' }]],
      [/SELECT user_uuid FROM core\.user_cache/, [{ user_uuid: USER }]],
      [/FROM core\.tenants/, [{ tenant_uuid: TENANT, plan_code: null }]],
      [/INSERT INTO business\.businesses/, [{ business_uuid: BIZ, business_type_uuid: TYPE }]],
      [/INSERT INTO inventory\.warehouses/, [{ warehouse_uuid: WH }]],
    ]);
    expect(out.created).toBe(true);
    expect(client.find(/INSERT INTO core\.tenants/)).toHaveLength(0);
  });
});

describe('Onboarding.setupBusiness — input', () => {
  it.each([
    [{ business_type_uuid: 'nope' }, /business type/i],
    [{ business_name: '  ' }, /business name/i],
    [{ business_name_en: '' }, /English name/i],
    [{ phone: '' }, /phone/i],
  ])('rejects %p with 400', async (over, msg) => {
    await expect(run(freshRules(), over)).rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(msg) });
  });

  it('unknown business type → 400', async () => {
    await expect(run(freshRules([[/FROM business\.business_types/, []]]))).rejects.toMatchObject({ statusCode: 400 });
  });

  it('accepts a core.business_types UUID from an available/planned sub-industry', async () => {
    const coreRules = [
      [/FROM core\.business_types/, [{ business_type_uuid: TYPE, name: 'Retail pharmacies', status: 'available' }]],
      [/FROM core\.subscription_plans/, [{ code: 'dokandar' }]],
      [/SELECT user_uuid FROM core\.user_cache/, [{ user_uuid: USER }]],
      [/INSERT INTO core\.tenants/, [{ tenant_uuid: TENANT, plan_code: 'vendor_free' }]],
      [/INSERT INTO business\.businesses/, [{ business_uuid: BIZ, business_type_uuid: TYPE }]],
      [/INSERT INTO inventory\.warehouses/, [{ warehouse_uuid: WH }]],
    ];
    const out = await run(coreRules);
    expect(out.created).toBe(true);
    expect(out.business_type_uuid).toBe(TYPE);
  });

  it('rejects a core.business_types UUID whose sub-industry is future with 400', async () => {
    const futureRules = [
      [/FROM core\.business_types/, [{ business_type_uuid: TYPE, name: 'Commercial banks', status: 'future' }]],
    ];
    await expect(run(futureRules)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('unknown requested plan → 400', async () => {
    await expect(run(freshRules([[/FROM core\.subscription_plans/, []]]))).rejects.toMatchObject({ statusCode: 400 });
  });

  it('no requested plan is fine (stored as null)', async () => {
    await run(freshRules(), { requested_plan_code: undefined });
    const tenant = client.find(/INSERT INTO core\.tenants/)[0];
    expect(tenant.params[insertCols(tenant.sql).indexOf('requested_plan_code')]).toBeNull();
    expect(client.find(/FROM core\.subscription_plans/)).toHaveLength(0);
  });

  it('needs a user and a company', async () => {
    await expect(run(freshRules(), {}, { userId: null })).rejects.toMatchObject({ statusCode: 401 });
    await expect(run(freshRules(), {}, { companyId: null })).rejects.toMatchObject({ statusCode: 400 });
  });
});

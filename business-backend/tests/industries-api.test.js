jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
const PlanModel = require('../src/models/PlanModel');
const IndustryModel = require('../src/models/IndustryModel');
const { slugOf } = require('../src/taxonomy/seedTaxonomy');

const PHARM_TYPE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SUPER_TYPE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const PLANS = [
  {
    code: 'vendor_free',
    name: 'গ্রামীণ ভেন্ডর',
    name_en: 'Grameen Vendor',
    audience: 'a',
    subscription_amount: '0',
    annual_amount: '0',
    features: ['marketplace'],
    limits: { products: 100, users: 1 },
    is_popular: false,
    display_order: 1,
  },
  {
    code: 'byabshayi',
    name: 'ব্যবসায়ী',
    name_en: 'Byabshayi',
    audience: 'c',
    subscription_amount: '1199.00',
    annual_amount: '11990.00',
    features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'multi_branch', 'warehouses', 'batch_expiry', 'serial_warranty', 'stock_transfer'],
    limits: { products: null, users: 10 },
    is_popular: false,
    display_order: 3,
  },
  {
    code: 'enterprise',
    name: 'এন্টারপ্রাইজ',
    name_en: 'Enterprise',
    audience: 'd',
    subscription_amount: '2999.00',
    annual_amount: '29990.00',
    features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'multi_branch', 'warehouses', 'batch_expiry', 'serial_warranty', 'stock_transfer', 'hr', 'payroll', 'courier', 'custom_receipt'],
    limits: { products: null, users: null },
    is_popular: false,
    display_order: 4,
  },
];

let app;
beforeEach(() => {
  app = createApp();
});
afterEach(() => jest.restoreAllMocks());

describe('IndustryModel.getCatalog (SQL assembly)', () => {
  it('excludes future sub-industries and groups without visible sub-industries', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({
        rows: [
          { id: 'commerce', code: 'IND-01', name: 'Commerce', status: 'active', sort_order: 1 },
          { id: 'finance_grp', code: 'IND-06', name: 'Financial', status: 'active', sort_order: 6 },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          { id: 'pharmacy_medical_retail', group_id: 'commerce', name: 'Pharmacy', status: 'available', default_packs: ['pos_retail_operations', 'batch_serial_expiry'], sort_order: 2 },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          { business_type_uuid: PHARM_TYPE, code: 'retail_pharmacies', name: 'Retail pharmacies (medicine shops)', name_bn: null, sub_industry_id: 'pharmacy_medical_retail', extra_packs: [] },
          { business_type_uuid: SUPER_TYPE, code: 'supermarkets', name: 'Supermarkets', name_bn: null, sub_industry_id: 'pharmacy_medical_retail', extra_packs: ['hr_payroll_attendance'] },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          { id: 'pos_retail_operations', name: 'POS & Retail', build_status: 'partial', build_state: 'partial', feature_keys: ['pos'] },
          { id: 'batch_serial_expiry', name: 'Batch & Expiry', build_status: 'partial', build_state: 'partial', feature_keys: ['batch_expiry'] },
        ],
      });

    const catalog = await IndustryModel.getCatalog();
    expect(exec).toHaveBeenCalledTimes(4);
    expect(exec.mock.calls[1][0]).toMatch(/status\s*<>\s*'future'/);
    expect(catalog.groups).toHaveLength(1);
    expect(catalog.groups[0].id).toBe('commerce');
    expect(catalog.groups[0].nameBn).toBeNull();
    expect(catalog.groups[0].subIndustries[0].businessTypes).toHaveLength(2);
    expect(catalog.groups[0].subIndustries[0].businessTypes[1].extraPacks).toEqual(['hr_payroll_attendance']);
    expect(catalog.packs.pos_retail_operations.buildState).toBe('partial');
  });

  it('attaches Bangla names from taxonomy-bn.json on groups, sub-industries, and business types', async () => {
    jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({
        rows: [{ id: 'commerce_trading_retail', code: 'IND-01', name: 'Commerce, trading & retail', status: 'active', sort_order: 1 }],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 'pharmacy_medical_retail', group_id: 'commerce_trading_retail', name: 'Pharmacy, healthcare retail & medical supplies', status: 'available', default_packs: ['pos_retail_operations'], sort_order: 2 }],
      })
      .mockResolvedValueOnce({
        rows: [{ business_type_uuid: PHARM_TYPE, code: 'retail_pharmacies_medicine_shops', name: 'Retail pharmacies (medicine shops)', name_bn: null, sub_industry_id: 'pharmacy_medical_retail', extra_packs: [] }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const catalog = await IndustryModel.getCatalog();
    expect(catalog.groups[0].nameBn).toMatch(/[\u0980-\u09FF]/);
    expect(catalog.groups[0].subIndustries[0].nameBn).toMatch(/[\u0980-\u09FF]/);
    expect(catalog.groups[0].subIndustries[0].businessTypes[0].nameBn).toMatch(/[\u0980-\u09FF]/);
  });
});

describe('schemas/data/taxonomy-bn.json completeness', () => {
  it('provides a Bangla translation for every group, sub-industry, and business type in the taxonomy', () => {
    const taxonomy = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '..', '..', 'bangladesh_erp_industry_taxonomy.json'), 'utf8'),
    );
    const bn = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '..', 'schemas', 'data', 'taxonomy-bn.json'), 'utf8'),
    );

    const groupIds = taxonomy.industry_groups.map((g) => g.id).sort();
    const subIds = taxonomy.industry_groups.flatMap((g) => g.sub_industries.map((s) => s.id)).sort();
    const typeCodes = taxonomy.industry_groups
      .flatMap((g) => g.sub_industries.flatMap((s) => s.business_types.map((t) => slugOf(t))))
      .sort();

    expect(Object.keys(bn.groups || {}).sort()).toEqual(groupIds);
    expect(Object.keys(bn.subIndustries || {}).sort()).toEqual(subIds);
    expect(Object.keys(bn.businessTypes || {}).sort()).toEqual(typeCodes);

    [...Object.values(bn.groups), ...Object.values(bn.subIndustries), ...Object.values(bn.businessTypes)].forEach((val) => {
      expect(typeof val).toBe('string');
      expect(val.trim().length).toBeGreaterThan(0);
      expect(val).toMatch(/[\u0980-\u09FF]/);
    });
  });
});

describe('GET /api/v1/industries (public)', () => {
  it('returns the taxonomy catalog without authentication', async () => {
    const sample = {
      groups: [
        {
          id: 'commerce_trading_retail',
          code: 'IND-01',
          name: 'Commerce, trading & retail',
          subIndustries: [
            {
              id: 'pharmacy_medical_retail',
              name: 'Pharmacy',
              status: 'available',
              defaultPacks: ['pos_retail_operations', 'batch_serial_expiry'],
              businessTypes: [
                { businessTypeUuid: PHARM_TYPE, code: 'retail_pharmacies', name: 'Retail pharmacies', nameBn: null, extraPacks: [] },
              ],
            },
          ],
        },
      ],
      packs: { pos_retail_operations: { id: 'pos_retail_operations', name: 'POS', buildState: 'partial', featureKeys: ['pos'] } },
    };
    jest.spyOn(IndustryModel, 'getCatalog').mockResolvedValue(sample);

    const res = await request(app).get('/api/v1/industries');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual(sample);
  });
});

describe('GET /api/v1/plans?business_type_uuid=...', () => {
  beforeEach(() => {
    jest.spyOn(PlanModel, 'listActive').mockResolvedValue(PLANS);
  });

  it('without business_type_uuid keeps full plan features and omits industry key', async () => {
    const res = await request(app).get('/api/v1/plans');
    expect(res.status).toBe(200);
    const ent = res.body.data.find((p) => p.code === 'enterprise');
    expect(ent.features).toContain('hr');
    expect(ent.industry).toBeUndefined();
  });

  it('rejects malformed business_type_uuid with 400', async () => {
    const res = await request(app).get('/api/v1/plans?business_type_uuid=not-a-uuid');
    expect(res.status).toBe(400);
  });

  it('returns 404 when the business type is unknown or in a future sub-industry', async () => {
    jest.spyOn(IndustryModel, 'getTypeIndustry').mockResolvedValue(null);
    const res = await request(app).get(`/api/v1/plans?business_type_uuid=${PHARM_TYPE}`);
    expect(res.status).toBe(404);
  });

  it('tailors plan features to the chosen business type and adds pack prices', async () => {
    jest.spyOn(IndustryModel, 'getTypeIndustry').mockResolvedValue({
      subIndustryId: 'pharmacy_medical_retail',
      status: 'available',
      packIds: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'],
    });
    jest.spyOn(IndustryModel, 'getPackPrices').mockResolvedValue({
      byabshayi: { monthly: 100, annual: 1000 },
    });

    const res = await request(app).get(`/api/v1/plans?business_type_uuid=${PHARM_TYPE}`);
    expect(res.status).toBe(200);
    const byabshayi = res.body.data.find((p) => p.code === 'byabshayi');
    expect(byabshayi.features).toContain('batch_expiry');
    expect(byabshayi.features).not.toContain('serial_warranty');
    expect(byabshayi.monthly).toBe(1299);
    expect(byabshayi.annual).toBe(12990);
    expect(byabshayi.industry).toEqual({
      subIndustryId: 'pharmacy_medical_retail',
      packs: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'],
    });

    const ent = res.body.data.find((p) => p.code === 'enterprise');
    expect(ent.features).not.toContain('hr');
    expect(ent.features).not.toContain('payroll');
    expect(ent.monthly).toBe(2999);
  });
});

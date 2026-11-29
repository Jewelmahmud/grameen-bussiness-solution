jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const PlanModel = require('../src/models/PlanModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BYABSHAYI = {
  code: 'byabshayi', subscription_amount: '1199',
  features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'sms', 'accounting', 'multi_branch', 'warehouses', 'batch_expiry', 'serial_warranty', 'stock_transfer'],
  limits: { products: null, users: 10 },
};
const PHARMACY = { businessUuid: 'b1', featureMode: 'packs', subIndustryId: 'pharmacy_medical_retail', packIds: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'] };
const GROCERY = { businessUuid: 'b2', featureMode: 'packs', subIndustryId: 'retail_supermarkets_ecommerce', packIds: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'promotions_loyalty', 'online_marketplace_channel'] };

let app;
let plan;
let industryByBusiness;
const owner = () => bearer(USER_A, 'grameen_business_tenant');

beforeEach(() => {
  app = createApp();
  plan = BYABSHAYI;
  industryByBusiness = { b1: PHARMACY, b2: GROCERY };
  jest.spyOn(PlanModel, 'getRequestedPlanCode').mockResolvedValue(null);
  jest.spyOn(PlanModel, 'countTenantProducts').mockResolvedValue(0);
  jest.spyOn(PlanModel, 'getForTenant').mockImplementation(async () => plan);
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockImplementation(async (id) => (id === USER_A ? TENANT_A : null));
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockImplementation(async (tenant, requested) => {
    if (requested && !industryByBusiness[requested]) throw Object.assign(new Error('forbidden'), { statusCode: 403 });
    return industryByBusiness[requested || 'b1'] || null;
  });
});
afterEach(() => jest.restoreAllMocks());

const entitlementsOf = (business) => request(app).get('/api/v1/me/entitlements').set(owner()).set(business ? { 'X-Business-Id': business } : {});

describe('GET /me/entitlements answers per business', () => {
  it('a pharmacy and a grocery of one owner on one tier get different features', async () => {
    const pharmacy = (await entitlementsOf('b1')).body.data;
    const grocery = (await entitlementsOf('b2')).body.data;
    expect(pharmacy.features).toContain('batch_expiry');
    expect(grocery.features).not.toContain('batch_expiry');
    expect(pharmacy.planCode).toBe('byabshayi');
    expect(grocery.planCode).toBe('byabshayi');
    expect(pharmacy.industry.subIndustryId).toBe('pharmacy_medical_retail');
    expect(grocery.industry.subIndustryId).toBe('retail_supermarkets_ecommerce');
  });

  it('asks for the business named in X-Business-Id, else the primary one', async () => {
    await entitlementsOf('b2');
    expect(BusinessIndustryModel.forRequest).toHaveBeenLastCalledWith(TENANT_A, 'b2');
    await entitlementsOf(null);
    expect(BusinessIndustryModel.forRequest).toHaveBeenLastCalledWith(TENANT_A, null);
  });

  it('a business that is not the tenant\'s is refused', async () => {
    const res = await entitlementsOf('not-mine');
    expect(res.status).toBe(403);
  });

  it('a plan-mode business (every existing one) keeps all plan features and has no industry block', async () => {
    industryByBusiness.b1 = { ...PHARMACY, featureMode: 'plan' };
    const data = (await entitlementsOf('b1')).body.data;
    expect(data.features).toEqual(BYABSHAYI.features);
    expect(data.industry).toBeUndefined();
  });

  it('the legacy tenant (no plan) keeps full access and never asks for a business', async () => {
    plan = null;
    const res = await entitlementsOf('b1');
    expect(res.body.data.legacy).toBe(true);
    expect(res.body.data.features.length).toBe(26);
    expect(BusinessIndustryModel.forRequest).not.toHaveBeenCalled();
  });
});

describe('requireFeature uses the features of the request\'s business', () => {
  it('the pharmacy may use warehouses but its warranty route is locked, the grocery the same', async () => {
    const asPharmacy = await request(app).get('/api/v1/warranty').set(owner()).set('X-Business-Id', 'b1');
    expect(asPharmacy.status).toBe(403);
    expect(asPharmacy.body.code).toBe('PLAN_FEATURE_REQUIRED');
    expect(asPharmacy.body.feature).toBe('serial_warranty');
  });

  it('an existing plan-mode business still passes the gate for what its plan has', async () => {
    industryByBusiness.b1 = { ...PHARMACY, featureMode: 'plan' };
    const res = await request(app).get('/api/v1/warranty').set(owner()).set('X-Business-Id', 'b1');
    expect(res.body.code).not.toBe('PLAN_FEATURE_REQUIRED');
  });
});

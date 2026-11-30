jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const PlanModel = require('../src/models/PlanModel');
const SubscriptionLifecycleModel = require('../src/models/SubscriptionLifecycleModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessModel = require('../src/models/BusinessModel');
const ProductModel = require('../src/models/ProductModel');
const { bearer, TENANT_A, USER_A, ADMIN_ID } = require('./helpers/auth');

const PLANS = {
  vendor_free: { code: 'vendor_free', name: 'গ্রামীণ ভেন্ডর', name_en: 'Grameen Vendor', audience: 'a', subscription_amount: '0', annual_amount: '0', features: ['marketplace'], limits: { products: 100, users: 1 }, is_popular: false, display_order: 1 },
  dokandar: { code: 'dokandar', name: 'দোকানদার', name_en: 'Dokandar', audience: 'b', subscription_amount: '499.00', annual_amount: '4990.00', features: ['marketplace', 'pos', 'khata', 'inventory'], limits: { products: 1500, users: 3 }, is_popular: true, display_order: 2 },
  byabshayi: { code: 'byabshayi', name: 'ব্যবসায়ী', name_en: 'Byabshayi', audience: 'c', subscription_amount: '1199.00', annual_amount: '11990.00', features: ['marketplace', 'pos', 'khata', 'accounting'], limits: { products: null }, is_popular: false, display_order: 3 },
};

let app;
let tenantPlan; // plan row of TENANT_A, or null when there is none to read
let productCount;
let requestedPlan;

beforeEach(() => {
  app = createApp();
  tenantPlan = PLANS.vendor_free;
  productCount = 0;
  requestedPlan = null;
  jest.spyOn(PlanModel, 'getRequestedPlanCode').mockImplementation(async () => requestedPlan);
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockImplementation(async (id) => (id === USER_A ? TENANT_A : null));
  jest.spyOn(PlanModel, 'listActive').mockResolvedValue(Object.values(PLANS));
  jest.spyOn(PlanModel, 'getByCode').mockImplementation(async (code) => PLANS[code] || null);
  jest.spyOn(PlanModel, 'getForTenant').mockImplementation(async () => tenantPlan);
  jest.spyOn(SubscriptionLifecycleModel, 'getCurrentForTenant').mockResolvedValue(null);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null); // no business: plan features only
  jest.spyOn(PlanModel, 'countTenantProducts').mockImplementation(async () => productCount);
  jest.spyOn(BusinessModel, 'updateSubscriptionPlan').mockResolvedValue({});
});
afterEach(() => jest.restoreAllMocks());

const owner = () => bearer(USER_A, 'grameen_business_tenant');

describe('GET /api/v1/plans (public)', () => {
  it('lists the active plans for the pricing page without a login', async () => {
    const res = await request(app).get('/api/v1/plans');
    expect(res.status).toBe(200);
    expect(res.body.data[1]).toEqual({
      code: 'dokandar', name: 'দোকানদার', nameEn: 'Dokandar', audience: 'b',
      monthly: 499, annual: 4990, free: false, popular: true,
      features: ['marketplace', 'pos', 'khata', 'inventory'], limits: expect.objectContaining({ products: 1500, users: 3 }),
    });
    expect(res.body.data[0].free).toBe(true);
  });
});

describe('GET /api/v1/me/entitlements', () => {
  it('needs a login', async () => {
    expect((await request(app).get('/api/v1/me/entitlements')).status).toBe(401);
  });

  it("returns the tenant's plan, features, limits and product usage", async () => {
    productCount = 42;
    const res = await request(app).get('/api/v1/me/entitlements').set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      planCode: 'vendor_free', free: true, features: ['marketplace'],
      limits: expect.objectContaining({ products: 100 }), usage: { products: 42 },
    });
  });

  it('gives a tenant with no plan to read the free plan', async () => {
    tenantPlan = null;
    const res = await request(app).get('/api/v1/me/entitlements').set(owner());
    expect(res.body.data).toMatchObject({ planCode: 'vendor_free', free: true, features: ['marketplace'] });
    expect(res.body.data.limits.products).toBe(100);
    expect(res.body.data).not.toHaveProperty('legacy');
  });

  it('returns the plan the vendor asked for at sign-up', async () => {
    requestedPlan = 'dokandar';
    const res = await request(app).get('/api/v1/me/entitlements').set(owner());
    expect(res.body.data.requestedPlanCode).toBe('dokandar');
  });

  it('requestedPlanCode is null when none was asked for', async () => {
    const res = await request(app).get('/api/v1/me/entitlements').set(owner());
    expect(res.body.data.requestedPlanCode).toBeNull();
  });

  it('a failed sign-up plan lookup does not break the entitlements', async () => {
    PlanModel.getRequestedPlanCode.mockRejectedValue(new Error('column "requested_plan_code" does not exist'));
    const res = await request(app).get('/api/v1/me/entitlements').set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ planCode: 'vendor_free', requestedPlanCode: null });
  });

  it('platform admins get unrestricted entitlements, like the API gates treat them', async () => {
    const res = await request(app).get('/api/v1/me/entitlements').set(bearer(ADMIN_ID, 'admin'));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ bypass: true, free: false, requestedPlanCode: null });
    expect(res.body.data.limits.products).toBeNull();
    expect(res.body.data).not.toHaveProperty('legacy');
    expect(res.body.data.features).toEqual(expect.arrayContaining(['hr', 'accounting', 'pos']));
    expect(PlanModel.getForTenant).not.toHaveBeenCalled();
  });
});

describe('feature gates', () => {
  it('a free vendor cannot open the POS and is told which feature is missing', async () => {
    const res = await request(app).get('/api/v1/pos/products').set(owner());
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ success: false, code: 'PLAN_FEATURE_REQUIRED', feature: 'pos', planCode: 'vendor_free' });
  });

  it.each([
    ['/api/v1/pos/products', 'pos'],
    ['/api/v1/hr/employees', 'hr'],
    ['/api/v1/purchasing/suppliers', 'purchasing'],
    ['/api/v1/inventory/stock', 'inventory'],
    ['/api/v1/finance/halkhata', 'khata'],
    ['/api/v1/finance/accounts', 'accounting'],
    ['/api/v1/logistics/couriers', 'courier'],
  ])('%s needs the %s feature', async (url, feature) => {
    const res = await request(app).get(url).set(owner());
    expect(res.status).toBe(403);
    expect(res.body.feature).toBe(feature);
  });

  it('a Dokandar tenant passes the POS gate', async () => {
    tenantPlan = PLANS.dokandar;
    const res = await request(app).get('/api/v1/pos/products').set(owner());
    expect(res.body.code).not.toBe('PLAN_FEATURE_REQUIRED');
  });

  it('a Dokandar tenant has khata but not accounting', async () => {
    tenantPlan = PLANS.dokandar;
    expect((await request(app).get('/api/v1/finance/halkhata').set(owner())).body.code).not.toBe('PLAN_FEATURE_REQUIRED');
    expect((await request(app).get('/api/v1/finance/accounts').set(owner())).body.feature).toBe('accounting');
  });

  it('a tenant with no plan to read is held to the free plan', async () => {
    tenantPlan = null;
    const res = await request(app).get('/api/v1/pos/products').set(owner());
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ code: 'PLAN_FEATURE_REQUIRED', planCode: 'vendor_free' });
  });

  it('platform admins are not gated', async () => {
    const res = await request(app).get('/api/v1/pos/products').set(bearer(ADMIN_ID, 'admin'));
    expect(res.body.code).not.toBe('PLAN_FEATURE_REQUIRED');
    expect(PlanModel.getForTenant).not.toHaveBeenCalled();
  });
});

describe('product limit', () => {
  const create = () => request(app).post('/api/v1/catalog/products').set(owner()).send({
    business_uuid: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Rice', sku: 'R1', selling_price: 50,
  });

  beforeEach(() => jest.spyOn(ProductModel, 'createProduct').mockResolvedValue({ product_uuid: 'p' }));

  it('a free vendor can add product number 100', async () => {
    productCount = 99;
    expect((await create()).status).toBe(201);
  });

  it('a free vendor cannot add product number 101', async () => {
    productCount = 100;
    const res = await create();
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ code: 'PLAN_LIMIT_REACHED', limit: 'products', max: 100 });
    expect(ProductModel.createProduct).not.toHaveBeenCalled();
  });

  it('unlimited plans are not counted against', async () => {
    tenantPlan = PLANS.byabshayi;
    productCount = 50000;
    expect((await create()).status).toBe(201);
  });
});

describe('POST /api/v1/subscription/upgrade', () => {
  it('cannot switch to a paid plan without paying', async () => {
    const res = await request(app).post('/api/v1/subscription/upgrade').set(owner()).send({ planId: 'byabshayi' });
    expect(res.status).toBe(402);
    expect(res.body.code).toBe('PAYMENT_REQUIRED');
    expect(BusinessModel.updateSubscriptionPlan).not.toHaveBeenCalled();
  });

  it('can switch to the free plan', async () => {
    tenantPlan = PLANS.dokandar;
    const res = await request(app).post('/api/v1/subscription/upgrade').set(owner()).send({ planId: 'vendor_free' });
    expect(res.status).toBe(200);
    expect(BusinessModel.updateSubscriptionPlan).toHaveBeenCalledWith(TENANT_A, 'vendor_free');
  });

  it('rejects an unknown plan', async () => {
    const res = await request(app).post('/api/v1/subscription/upgrade').set(owner()).send({ planId: 'nope' });
    expect(res.status).toBe(404);
  });
});

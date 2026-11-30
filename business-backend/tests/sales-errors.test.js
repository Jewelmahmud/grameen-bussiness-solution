jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const SaleModel = require('../src/models/SaleModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');
const BIZ_T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S_T = { tenantUuid: TENANT_A, businessUuid: BIZ_T };

const P = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const RAW = 'value too long for type character varying(100)';

let app;
beforeEach(() => {
  app = createApp();
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_T);
  jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
});
afterEach(() => jest.restoreAllMocks());

const owner = () => bearer(USER_A, 'grameen_business_tenant');
const sale = { items: [{ productId: P, quantity: 1, unitPrice: 100 }] };

describe('sale errors never show raw database text', () => {
  it('POST /sales/pos: a DB error becomes a generic 500', async () => {
    jest.spyOn(SaleModel, 'createOrder').mockRejectedValue(new Error(RAW));
    const res = await request(app).post('/api/v1/sales/pos').set(owner()).send(sale);
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('character varying');
  });

  it('POST /sales/pos: the model\'s own 4xx message still reaches the cashier', async () => {
    jest.spyOn(SaleModel, 'createOrder').mockRejectedValue(Object.assign(new Error('This IMEI already has an active warranty'), { statusCode: 409 }));
    const res = await request(app).post('/api/v1/sales/pos').set(owner()).send(sale);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('This IMEI already has an active warranty');
  });

  it('batch sync: a DB error in one sale is reported generically', async () => {
    jest.spyOn(SaleModel, 'createOrder')
      .mockRejectedValueOnce(new Error(RAW))
      .mockRejectedValueOnce(Object.assign(new Error('IMEI must be 15 digits'), { statusCode: 400 }));
    const res = await request(app).post('/api/v1/sales/pos/batch').set(owner()).send({ sales: [sale, sale] });
    expect(JSON.stringify(res.body)).not.toContain('character varying');
    expect(JSON.stringify(res.body)).toContain('IMEI must be 15 digits');
  });
});

jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const WarrantyModel = require('../src/models/WarrantyModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');
const BIZ_T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S_T = { tenantUuid: TENANT_A, businessUuid: BIZ_T };

const W = '99999999-0000-4000-8000-000000000001';
const C = '88888888-0000-4000-8000-000000000001';
const DOKANDAR = { code: 'dokandar', features: ['marketplace', 'pos', 'khata', 'inventory'], limits: {} };

let app;
beforeEach(() => {
  app = createApp();
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_T);
  jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null); // plan-mode business: plan features only
  jest.spyOn(WarrantyModel, 'lookup').mockResolvedValue([{ warranty_uuid: W }]);
  jest.spyOn(WarrantyModel, 'list').mockResolvedValue([]);
  jest.spyOn(WarrantyModel, 'get').mockResolvedValue({ warranty_uuid: W, claims: [] });
  jest.spyOn(WarrantyModel, 'createClaim').mockResolvedValue({ claim_uuid: C, status: 'pending' });
  jest.spyOn(WarrantyModel, 'listClaims').mockResolvedValue([]);
  jest.spyOn(WarrantyModel, 'updateClaim').mockResolvedValue({ claim_uuid: C, status: 'approved' });
});
afterEach(() => jest.restoreAllMocks());

const owner = () => bearer(USER_A, 'grameen_business_tenant');

describe('warranty API', () => {
  it('needs a login', async () => {
    expect((await request(app).get('/api/v1/warranty/lookup?q=POS-1')).status).toBe(401);
  });

  it.each(['', 'a'])('refuses a too-short search %p without querying', async (q) => {
    const res = await request(app).get(`/api/v1/warranty/lookup?q=${q}`).set(owner());
    expect(res.status).toBe(400);
    expect(WarrantyModel.lookup).not.toHaveBeenCalled();
  });

  it('looks up in the caller\'s tenant, ignoring a tenant in the query', async () => {
    const res = await request(app)
      .get('/api/v1/warranty/lookup')
      .query({ q: '01712345678', tenant_uuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' })
      .set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([{ warranty_uuid: W }]);
    expect(WarrantyModel.lookup).toHaveBeenCalledWith(S_T, '01712345678');
  });

  it('needs the serial_warranty plan feature', async () => {
    PlanModel.getForTenant.mockResolvedValue(DOKANDAR);
    const res = await request(app).get('/api/v1/warranty/lookup?q=POS-1').set(owner());
    expect(res.status).toBe(403);
    expect(res.body.feature).toBe('serial_warranty');
  });

  it('lists warranties with filters', async () => {
    await request(app).get('/api/v1/warranty?status=active&expiring_within_days=30').set(owner());
    expect(WarrantyModel.list).toHaveBeenCalledWith(S_T, expect.objectContaining({ status: 'active', expiringWithinDays: '30' }));
  });

  it('gets one warranty with claims', async () => {
    const res = await request(app).get(`/api/v1/warranty/${W}`).set(owner());
    expect(res.status).toBe(200);
    expect(WarrantyModel.get).toHaveBeenCalledWith(S_T, W);
  });

  it('creates a claim as the calling user', async () => {
    const res = await request(app).post(`/api/v1/warranty/${W}/claims`).set(owner())
      .send({ issue_description: 'স্ক্রিন ভাঙা', claim_type: 'repair' });
    expect(res.status).toBe(201);
    expect(WarrantyModel.createClaim).toHaveBeenCalledWith(S_T, W, expect.objectContaining({
      issueDescription: 'স্ক্রিন ভাঙা', claimType: 'repair', overrideExpired: false, userId: USER_A,
    }));
  });

  it('a claim needs an issue description', async () => {
    const res = await request(app).post(`/api/v1/warranty/${W}/claims`).set(owner()).send({});
    expect(res.status).toBe(400);
    expect(WarrantyModel.createClaim).not.toHaveBeenCalled();
  });

  it('lists claims and moves a claim', async () => {
    expect((await request(app).get('/api/v1/warranty/claims?status=pending').set(owner())).status).toBe(200);
    expect(WarrantyModel.listClaims).toHaveBeenCalledWith(S_T, expect.objectContaining({ status: 'pending' }));
    expect(WarrantyModel.get).not.toHaveBeenCalled(); // /claims is not read as a warranty id

    const res = await request(app).patch(`/api/v1/warranty/claims/${C}`).set(owner())
      .send({ status: 'completed', resolution_type: 'replace', cost: 450, resolution_notes: 'ok' });
    expect(res.status).toBe(200);
    expect(WarrantyModel.updateClaim).toHaveBeenCalledWith(S_T, C, {
      status: 'completed', resolutionType: 'replace', cost: 450, resolutionNotes: 'ok', userId: USER_A,
    });
  });

  it('passes the model\'s own 4xx through', async () => {
    WarrantyModel.createClaim.mockRejectedValue(Object.assign(new Error('Warranty has expired'), { statusCode: 400 }));
    const res = await request(app).post(`/api/v1/warranty/${W}/claims`).set(owner()).send({ issue_description: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Warranty has expired');
  });

  it('never shows raw database errors', async () => {
    WarrantyModel.lookup.mockRejectedValue(new Error('relation "warranty.warranties" does not exist'));
    const res = await request(app).get('/api/v1/warranty/lookup?q=POS-1').set(owner());
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/relation|column|warranty\.warranties/);
  });
});

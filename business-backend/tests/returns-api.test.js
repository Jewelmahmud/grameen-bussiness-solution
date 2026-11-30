jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const ReturnModel = require('../src/models/ReturnModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');
const BIZ_T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S_T = { tenantUuid: TENANT_A, businessUuid: BIZ_T };

const O = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const R = '99999999-0000-4000-8000-000000000001';
const P = 'cccccccc-cccc-4ccc-8ccc-000000000001';

let app;
beforeEach(() => {
  app = createApp();
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_T);
  jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  jest.spyOn(ReturnModel, 'create').mockResolvedValue({ return_uuid: R, status: 'pending' });
  jest.spyOn(ReturnModel, 'approve').mockResolvedValue({ return_uuid: R, status: 'approved' });
  jest.spyOn(ReturnModel, 'reject').mockResolvedValue({ return_uuid: R, status: 'rejected' });
  jest.spyOn(ReturnModel, 'list').mockResolvedValue([{ return_uuid: R }]);
});
afterEach(() => jest.restoreAllMocks());

const owner = () => bearer(USER_A, 'grameen_business_tenant');

describe('sales returns API', () => {
  it('needs a login', async () => {
    expect((await request(app).get('/api/v1/sales/returns')).status).toBe(401);
  });

  it("lists the tenant's returns", async () => {
    const res = await request(app).get('/api/v1/sales/returns').set(owner());
    expect(res.status).toBe(200);
    expect(ReturnModel.list).toHaveBeenCalledWith(expect.objectContaining({ tenantUuid: TENANT_A, businessUuid: BIZ_T }));
  });

  it('creates a return for the caller\'s tenant and user', async () => {
    const res = await request(app).post('/api/v1/sales/returns').set(owner()).send({
      order_uuid: O, reason: 'ত্রুটিপূর্ণ', items: [{ product_uuid: P, quantity: 1, condition: 'damaged' }], tenant_uuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    });
    expect(res.status).toBe(201);
    expect(ReturnModel.create).toHaveBeenCalledWith({
      tenantUuid: TENANT_A, businessUuid: BIZ_T, userId: USER_A, orderUuid: O, reason: 'ত্রুটিপূর্ণ', notes: null,
      items: [{ product_uuid: P, quantity: 1, condition: 'damaged' }],
    });
  });

  it('passes model errors through with their status', async () => {
    ReturnModel.create.mockRejectedValue(Object.assign(new Error('বেশি'), { statusCode: 400 }));
    const res = await request(app).post('/api/v1/sales/returns').set(owner()).send({ order_uuid: O, items: [] });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('বেশি');
  });

  it.each([['approve', 'approved'], ['reject', 'rejected']])('%s a return', async (action, status) => {
    const res = await request(app).patch(`/api/v1/sales/returns/${R}/${action}`).set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe(status);
    expect(ReturnModel[action]).toHaveBeenCalledWith({ tenantUuid: TENANT_A, businessUuid: BIZ_T, returnUuid: R, userId: USER_A });
  });

  it('support staff can list but not approve', async () => {
    const support = bearer(USER_A, 'grameen_bazaar_support');
    expect((await request(app).get('/api/v1/sales/returns').set(support)).status).toBe(200);
    expect((await request(app).patch(`/api/v1/sales/returns/${R}/approve`).set(support)).status).toBe(403);
  });
});

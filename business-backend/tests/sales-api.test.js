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
const CLIENT_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const ORDER = { order_uuid: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', order_number: 'POS-1', total_amount: '100', paid_amount: '100', due_amount: '0', status: 'completed', payment_status: 'paid' };

let app;
beforeEach(() => {
  app = createApp();
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_T);
  jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  jest.spyOn(SaleModel, 'createOrder').mockResolvedValue(ORDER);
});
afterEach(() => jest.restoreAllMocks());

const owner = () => bearer(USER_A, 'grameen_business_tenant');
const sale = (extra = {}) => ({ items: [{ productId: P, quantity: 1, unitPrice: 100 }], ...extra });

describe('POST /api/v1/sales/pos', () => {
  it('passes the channel and the client sale id to the model', async () => {
    const res = await request(app).post('/api/v1/sales/pos').set(owner()).send(sale({ channel: 'mobile', client_uuid: CLIENT_ID }));
    expect(res.status).toBe(201);
    expect(SaleModel.createOrder).toHaveBeenCalledWith(expect.objectContaining({ channel: 'mobile', clientUuid: CLIENT_ID, tenantUuid: TENANT_A, businessUuid: BIZ_T }));
  });

  it('defaults the channel to pos', async () => {
    await request(app).post('/api/v1/sales/pos').set(owner()).send(sale());
    expect(SaleModel.createOrder).toHaveBeenCalledWith(expect.objectContaining({ channel: 'pos', clientUuid: null }));
  });

  it('answers 200 (not 201) and flags a sale that was already stored', async () => {
    SaleModel.createOrder.mockResolvedValue({ ...ORDER, duplicate: true });
    const res = await request(app).post('/api/v1/sales/pos').set(owner()).send(sale({ client_uuid: CLIENT_ID }));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ order_uuid: ORDER.order_uuid, duplicate: true });
  });

  it('the web POS endpoint always records the pos channel', async () => {
    await request(app).post('/api/v1/pos/sales').set(owner()).send(sale({ channel: 'grameenbazaar' }));
    expect(SaleModel.createOrder).toHaveBeenCalledWith(expect.objectContaining({ channel: 'pos' }));
  });
});

describe('POST /api/v1/pos/sync/offline-sales', () => {
  it('sends each offline sale with its client id and reports duplicates as stored', async () => {
    SaleModel.createOrder
      .mockResolvedValueOnce(ORDER)
      .mockResolvedValueOnce({ ...ORDER, order_uuid: 'x', duplicate: true });
    const res = await request(app).post('/api/v1/pos/sync/offline-sales').set(owner()).send({
      sales: [sale({ client_uuid: CLIENT_ID }), sale({ clientId: 'aaaaaaaa-0000-4000-8000-000000000001' })],
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ created: 1, duplicates: 1, failed: 0 });
    expect(SaleModel.createOrder.mock.calls.map((c) => [c[0].clientUuid, c[0].channel])).toEqual([
      [CLIENT_ID, 'pos'],
      ['aaaaaaaa-0000-4000-8000-000000000001', 'pos'],
    ]);
  });
});

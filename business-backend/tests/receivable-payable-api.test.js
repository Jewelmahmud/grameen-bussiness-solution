jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const CustomerDuesModel = require('../src/models/CustomerDuesModel');
const PurchasingModel = require('../src/models/PurchasingModel');
const SafeQuery = require('../src/utils/safeQuery');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BUSINESS_A = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SUPPLIER_1 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const owner = () => bearer(USER_A, 'grameen_business_tenant');

let app;
let tenantPlan;

beforeEach(() => {
  app = createApp();
  tenantPlan = {
    code: 'dokandar',
    name: 'দোকানদার',
    subscription_amount: '499.00',
    features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports'],
    limits: { products: 1500, users: 3 },
  };
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BUSINESS_A);
  jest.spyOn(PlanModel, 'getForTenant').mockImplementation(async () => tenantPlan);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
});

afterEach(() => jest.restoreAllMocks());

describe('GET /api/v1/finance/halkhata/ageing', () => {
  it('requires auth and the khata plan feature', async () => {
    expect((await request(app).get('/api/v1/finance/halkhata/ageing')).status).toBe(401);

    tenantPlan = { code: 'vendor_free', subscription_amount: '0', features: ['marketplace'], limits: {} };
    const freeRes = await request(app).get('/api/v1/finance/halkhata/ageing').set(owner());
    expect(freeRes.status).toBe(403);
    expect(freeRes.body.code).toBe('PLAN_FEATURE_REQUIRED');
  });

  it('rejects invalid as_of_date with 400', async () => {
    const res = await request(app)
      .get('/api/v1/finance/halkhata/ageing?as_of_date=not-a-date')
      .set(owner());
    expect(res.status).toBe(400);
  });

  it('returns receivable ageing report scoped to active business', async () => {
    const spy = jest.spyOn(CustomerDuesModel, 'ageingReport').mockResolvedValue({
      as_of_date: '2026-11-26',
      items: [
        {
          customer_uuid: 'c-1',
          name: 'রহিম মিয়া',
          phone: '01711000111',
          customer_code: 'CUS-00001',
          total: 1200,
          current: 500,
          days_31_60: 700,
          days_61_90: 0,
          over_90: 0,
          oldest_unpaid_date: '2026-10-10',
        },
      ],
      totals: { count: 1, total: 1200, current: 500, days_31_60: 700, days_61_90: 0, over_90: 0 },
    });

    const res = await request(app)
      .get('/api/v1/finance/halkhata/ageing?as_of_date=2026-11-26')
      .set(owner());

    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(
      { tenantUuid: TENANT_A, businessUuid: BUSINESS_A },
      { asOfDate: '2026-11-26' },
    );
    expect(res.body.data.totals.total).toBe(1200);
  });
});

describe('GET /api/v1/purchasing/suppliers/balances & statement', () => {
  it('routes /suppliers/balances before /suppliers/:supplierUuid and enforces purchasing feature', async () => {
    expect((await request(app).get('/api/v1/purchasing/suppliers/balances')).status).toBe(401);

    tenantPlan = { code: 'vendor_free', subscription_amount: '0', features: ['marketplace'], limits: {} };
    expect((await request(app).get('/api/v1/purchasing/suppliers/balances').set(owner())).status).toBe(403);
  });

  it('returns supplier payables ageing scoped to active business', async () => {
    const spy = jest.spyOn(PurchasingModel, 'listSupplierBalances').mockResolvedValue({
      as_of_date: '2026-11-26',
      items: [
        {
          supplier_uuid: SUPPLIER_1,
          name: 'আলী ট্রেডার্স',
          phone: '01811000222',
          total: 3500,
          current: 2000,
          days_31_60: 0,
          days_61_90: 1500,
          over_90: 0,
          oldest_unpaid_date: '2026-09-15',
        },
      ],
      totals: { count: 1, total: 3500, current: 2000, days_31_60: 0, days_61_90: 1500, over_90: 0 },
    });

    const res = await request(app)
      .get('/api/v1/purchasing/suppliers/balances?as_of_date=2026-11-26')
      .set(owner());

    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(
      { tenantUuid: TENANT_A, businessUuid: BUSINESS_A },
      { asOfDate: '2026-11-26' },
    );
    expect(res.body.data.items[0].name).toBe('আলী ট্রেডার্স');
  });

  it('returns supplier statement with opening, lines, totals, and closing, and validates UUID', async () => {
    const bad = await request(app)
      .get('/api/v1/purchasing/suppliers/not-a-uuid/statement')
      .set(owner());
    expect(bad.status).toBe(400);

    const spy = jest.spyOn(PurchasingModel, 'getSupplierStatement').mockResolvedValue({
      supplier: { supplier_uuid: SUPPLIER_1, name: 'আলী ট্রেডার্স', phone: '01811000222', opening_balance: 500 },
      start: '2026-11-01',
      end: '2026-11-26',
      opening: 500,
      lines: [
        { date: '2026-11-05', kind: 'purchase_order', ref: 'PO-202611-0001', charge: 1000, credit: 0, balance: 1500 },
      ],
      totals: { charges: 1000, credits: 0 },
      closing: 1500,
    });

    const res = await request(app)
      .get(`/api/v1/purchasing/suppliers/${SUPPLIER_1}/statement?start_date=2026-11-01&end_date=2026-11-26`)
      .set(owner());

    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(
      { tenantUuid: TENANT_A, businessUuid: BUSINESS_A },
      SUPPLIER_1,
      { start: '2026-11-01', end: '2026-11-26' },
    );
    expect(res.body.data.closing).toBe(1500);
  });
});

describe('Model SQL scoping and FIFO computation', () => {
  it('CustomerDuesModel.ageingReport queries tenant+business with ::text dates and computes FIFO buckets', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({
        rows: [
          { user_uuid: 'c-1', name: 'করিম', phone: '017', customer_code: 'CUS-1', opening_due: '200', created_at: '2026-08-01' },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          { customer_uuid: 'c-1', date: '2026-10-01', amount: '500' },
          { customer_uuid: 'c-1', date: '2026-11-20', amount: '300' },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ customer_uuid: 'c-1', refund_amount: '100' }],
      })
      .mockResolvedValueOnce({
        rows: [{ customer_uuid: 'c-1', paid_amount: '150' }],
      });

    const report = await CustomerDuesModel.ageingReport(
      { tenantUuid: TENANT_A, businessUuid: BUSINESS_A },
      { asOfDate: '2026-11-26' },
    );

    expect(exec).toHaveBeenCalledTimes(4);
    expect(exec.mock.calls[0][0]).toMatch(/tc\.business_uuid = \$2/);
    expect(report.items[0]).toMatchObject({
      customer_uuid: 'c-1',
      total: 750, // 200 + 500 + 300 - (100 + 150) -> 200 + 50 remaining paid out, 450 in 2026-10-01 (56 days = 31_60), 300 in current
      current: 300,
      days_31_60: 450,
      days_61_90: 0,
      over_90: 0,
    });
  });

  it('PurchasingModel.getSupplierStatement checks ownership in tenant+business and formats lines', async () => {
    jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({ rows: [] });
    await expect(
      PurchasingModel.getSupplierStatement({ tenantUuid: TENANT_A, businessUuid: BUSINESS_A }, SUPPLIER_1, { start: '2026-11-01', end: '2026-11-26' }),
    ).rejects.toMatchObject({ statusCode: 404 });

    jest.restoreAllMocks();
    const exec = jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({
        rows: [{ supplier_uuid: SUPPLIER_1, name: 'আলী', phone: '018', opening_balance: '100' }],
      })
      .mockResolvedValueOnce({
        rows: [
          { date: '2026-11-02', kind: 'purchase_order', amount: '600', ref: 'PO-1', created_at: '2026-11-02T09:00:00Z' },
          { date: '2026-11-06', kind: 'supplier_payment', amount: '250', ref: 'PAY-1', created_at: '2026-11-06T09:00:00Z' },
        ],
      });

    const st = await PurchasingModel.getSupplierStatement(
      { tenantUuid: TENANT_A, businessUuid: BUSINESS_A },
      SUPPLIER_1,
      { start: '2026-11-01', end: '2026-11-26' },
    );
    expect(exec).toHaveBeenCalledTimes(2);
    expect(st.closing).toBe(450);
    expect(st.lines).toHaveLength(2);
  });
});

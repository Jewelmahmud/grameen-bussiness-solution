jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
const posSessionRules = require('../src/pos/posSessionRules');
const PosSessionModel = require('../src/models/PosSessionModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };
const WH_1 = 'a1111111-1111-4111-8111-111111111111';
const SHF_1 = 'f1111111-1111-4111-8111-111111111111';

afterEach(() => jest.restoreAllMocks());

describe('posSessionRules pure calculations', () => {
  it('planOpenSession & planCloseSession reject negative amounts', () => {
    expect(() => posSessionRules.planOpenSession({ opening_balance: -1 })).toThrow(/শূন্য বা তার বেশি/);
    expect(() => posSessionRules.planCloseSession({ closing_balance: -5 })).toThrow(/শূন্য বা তার বেশি/);
    expect(posSessionRules.planOpenSession({ opening_balance: 500, device_id: 'POS-01' }).opening_balance).toBe(500);
  });

  it('planSplitPayments validates >= 2 tenders and exact sum match', () => {
    expect(() => posSessionRules.planSplitPayments({
      payments: [{ method: 'cash', amount: 100 }],
      total: 100,
    })).toThrow();

    const res = posSessionRules.planSplitPayments({
      payments: [
        { method: 'cash', amount: 600 },
        { method: 'mobile_banking', amount: 400 },
      ],
      total: 1000,
    });
    expect(res.payments).toHaveLength(2);
    expect(res.summaryNote).toMatch(/^\[split\]/);
  });

  it('computeZReport summarizes methods including split tenders, refunds, and cash variance', () => {
    const z = posSessionRules.computeZReport({
      session: {
        session_uuid: SHF_1,
        session_number: 'SHF-202611-0001',
        opening_balance: '1000.00',
        closing_balance: '1550.00',
        status: 'closed',
      },
      sales: [
        { total_amount: '500.00', discount_amount: '20.00', tax_amount: '0.00', payment_method: 'cash', notes: '' },
        { total_amount: '300.00', discount_amount: '0.00', tax_amount: '0.00', payment_method: 'card', notes: '' },
        {
          total_amount: '400.00',
          discount_amount: '0.00',
          tax_amount: '0.00',
          payment_method: 'split',
          notes: '[split] {"payments":[{"method":"cash","amount":150},{"method":"mobile_banking","amount":250}]}',
        },
      ],
      returns: [{ refund_amount: '100.00', payment_method: 'cash' }],
    });

    expect(z.sale_count).toBe(3);
    expect(z.net_sales).toBe(1200);
    expect(z.by_method.cash).toBe(650); // 500 + 150
    expect(z.by_method.card).toBe(300);
    expect(z.by_method.mobile_banking).toBe(250);
    expect(z.total_refunds).toBe(100);
    // expected = 1000 + 650 - 100 = 1550; difference = 1550 - 1550 = 0
    expect(z.expected_balance).toBe(1550);
    expect(z.difference).toBe(0);
  });
});

describe('PosSessionModel & POS Session Routes', () => {
  it('openSession refuses duplicate open shift for the same cashier with 409', async () => {
    const client = fakeClient([
      [/FROM sales\.pos_sessions[\s\S]*status = 'open'/, [{ session_uuid: SHF_1 }]],
    ]);
    jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(client));
    await expect(PosSessionModel.openSession(SCOPE_A, { opening_balance: 500 }, USER_A))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it('openSession and closeSession run cleanly inside transactions and return Z-Report', async () => {
    const openClient = fakeClient([
      [/FROM sales\.pos_sessions[\s\S]*status = 'open'/, []],
      [/FROM inventory\.warehouses/, [{ warehouse_uuid: WH_1, name: 'Main Store' }]],
      [/pg_advisory_xact_lock/, [{}]],
      [/COUNT\(\*\)/, [{ cnt: '0' }]],
      [/INSERT INTO sales\.pos_sessions/, (p) => [{
        session_uuid: SHF_1, session_number: p[2], warehouse_uuid: WH_1,
        opening_balance: '1000.00', status: 'open', opening_time: '2026-11-26 10:00:00',
      }]],
    ]);
    jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(openClient));
    const opened = await PosSessionModel.openSession(SCOPE_A, { opening_balance: 1000, warehouse_uuid: WH_1 }, USER_A);
    expect(opened.session_number).toMatch(/^SHF-\d{6}-0001$/);

    const closeClient = fakeClient([
      [/FROM sales\.pos_sessions[\s\S]*FOR UPDATE/, [{
        session_uuid: SHF_1, session_number: 'SHF-202611-0001',
        user_uuid: USER_A, opening_balance: '1000.00', status: 'open',
        opening_time: '2026-11-26 10:00:00', closing_time: null,
      }]],
      [/FROM sales\.orders/, [{ total_amount: '500.00', discount_amount: '0', tax_amount: '0', payment_method: 'cash', notes: '' }]],
      [/FROM sales\.returns/, []],
      [/UPDATE sales\.pos_sessions/, [{ session_uuid: SHF_1, status: 'closed', closing_balance: '1500.00' }]],
    ]);
    SafeQuery.transaction.mockImplementation((fn) => fn(closeClient));
    const z = await PosSessionModel.closeSession(SCOPE_A, SHF_1, { closing_balance: 1500 }, USER_A);
    expect(z.expected_balance).toBe(1500);
    expect(z.difference).toBe(0);
    expect(z.status).toBe('closed');
  });

  it('HTTP routes /pos/sessions* are protected and return 200/201', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'dokandar', features: ['pos', 'sales'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    jest.spyOn(PosSessionModel, 'getCurrentSession').mockResolvedValue({ session_uuid: SHF_1, session_number: 'SHF-202611-0001' });
    jest.spyOn(PosSessionModel, 'getZReport').mockResolvedValue({ session_uuid: SHF_1, net_sales: 800, expected_balance: 1800 });

    const app = createApp();
    const cur = await request(app).get('/api/v1/pos/sessions/current').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(cur.status).toBe(200);
    expect(cur.body.data.session_number).toBe('SHF-202611-0001');

    const zRes = await request(app).get(`/api/v1/pos/sessions/${SHF_1}/z-report`).set(bearer(USER_A, 'grameen_business_tenant'));
    expect(zRes.status).toBe(200);
    expect(zRes.body.data.expected_balance).toBe(1800);
  });
});

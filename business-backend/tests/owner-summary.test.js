/**
 * Phase 1 Task 9: the owner's combined view of all their businesses (read-only).
 * GET /api/v1/business/summary (not under /businesses: those GETs are public marketplace routes).
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const OwnerSummaryModel = require('../src/models/OwnerSummaryModel');
const CashBookModel = require('../src/models/CashBookModel');
const LedgerReportModel = require('../src/models/LedgerReportModel');
const Bookkeeper = require('../src/finance/bookkeeper');
const PlanModel = require('../src/models/PlanModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const BIZ_A = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BIZ_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const RANGE = { start: '2026-11-01', end: '2026-11-21' };

/** Fake answers per business: sales, cash in/out, due, net profit. */
const DATA = {
  [BIZ_A]: { name: 'এ দোকান', sales: '1000.50', cashIn: 900, cashOut: 100, due: '250.00', profit: 300 },
  [BIZ_B]: { name: 'বি দোকান', sales: '500.25', cashIn: 400, cashOut: 50, due: '0', profit: -20 },
};

function fakeDb({ accounting = true } = {}) {
  pool.query.mockImplementation(async (sql, params) => {
    const text = String(sql);
    if (/FROM business\.businesses/.test(text)) {
      return { rows: [BIZ_A, BIZ_B].map((id) => ({ business_uuid: id, name: DATA[id].name })), rowCount: 2 };
    }
    // the dues SQL also reads sales.orders inside its subquery, so test it first
    if (/FROM sales\.tenant_customers/.test(text)) return { rows: [{ total_due: DATA[params[1]].due }], rowCount: 1 };
    if (/FROM sales\.orders/.test(text)) return { rows: [{ sales_total: DATA[params[1]].sales }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
  jest.spyOn(CashBookModel, 'load').mockImplementation(async (scope) => ({ totals: { in: DATA[scope.businessUuid].cashIn, out: DATA[scope.businessUuid].cashOut } }));
  jest.spyOn(LedgerReportModel, 'profitAndLoss').mockImplementation(async (scope) => ({ net_profit: DATA[scope.businessUuid].profit }));
  jest.spyOn(Bookkeeper, 'enabled').mockResolvedValue(accounting);
}

beforeEach(() => { pool.query.mockReset(); pool.connect.mockReset(); });
afterEach(() => jest.restoreAllMocks());

describe('OwnerSummaryModel.summary', () => {
  it('lists every active business of the tenant with its own figures', async () => {
    fakeDb();
    const s = await OwnerSummaryModel.summary(T, RANGE);
    expect(s.businesses).toEqual([
      { business_uuid: BIZ_A, name: 'এ দোকান', sales_total: 1000.5, cash_in: 900, cash_out: 100, total_due: 250, net_profit: 300 },
      { business_uuid: BIZ_B, name: 'বি দোকান', sales_total: 500.25, cash_in: 400, cash_out: 50, total_due: 0, net_profit: -20 },
    ]);
  });

  it('totals equal the sum of the businesses', async () => {
    fakeDb();
    const { businesses, totals } = await OwnerSummaryModel.summary(T, RANGE);
    const sum = (k) => Math.round(businesses.reduce((a, b) => a + b[k], 0) * 100) / 100;
    expect(totals).toEqual({ sales_total: sum('sales_total'), cash_in: sum('cash_in'), cash_out: sum('cash_out'), total_due: sum('total_due'), net_profit: sum('net_profit') });
    expect(totals.sales_total).toBe(1500.75);
  });

  it('net profit is null where accounting is off, and the total stays null when no business has books', async () => {
    fakeDb({ accounting: false });
    const { businesses, totals } = await OwnerSummaryModel.summary(T, RANGE);
    expect(businesses.every((b) => b.net_profit === null)).toBe(true);
    expect(totals.net_profit).toBeNull();
    expect(LedgerReportModel.profitAndLoss).not.toHaveBeenCalled();
  });

  it("only businesses of this tenant are looked up, and every figure is read for one business of it", async () => {
    fakeDb();
    await OwnerSummaryModel.summary(T, RANGE);
    const lookup = pool.query.mock.calls.find(([sql]) => /FROM business\.businesses/.test(String(sql)));
    expect(String(lookup[0])).toMatch(/tenant_uuid = \$1/);
    expect(String(lookup[0])).toMatch(/is_active = true/);
    expect(lookup[1]).toEqual([T]);
    for (const [scope] of CashBookModel.load.mock.calls) expect(scope.tenantUuid).toBe(T);
    for (const [sql, params] of pool.query.mock.calls.filter(([s]) => /sales\.orders|tenant_customers/.test(String(s)))) {
      expect(String(sql)).toMatch(/tenant_uuid = \$1 AND .*business_uuid = \$2|business_uuid = \$2/);
      expect(params[0]).toBe(T);
    }
  });

  it('a tenant with no business has an empty summary with zero totals', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    expect(await OwnerSummaryModel.summary(T, RANGE)).toEqual({
      businesses: [], totals: { sales_total: 0, cash_in: 0, cash_out: 0, total_due: 0, net_profit: null },
    });
  });

  it('is read-only: no INSERT, UPDATE or DELETE is ever sent', async () => {
    fakeDb();
    await OwnerSummaryModel.summary(T, RANGE);
    expect(pool.query.mock.calls.map(([s]) => String(s)).join('\n')).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i);
  });
});

describe('GET /api/v1/business/summary', () => {
  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(OwnerSummaryModel, 'summary').mockResolvedValue({ businesses: [], totals: {} });
  });

  it('is not public', async () => {
    expect((await request(createApp()).get('/api/v1/business/summary')).status).toBe(401);
  });

  it('answers the owner with the summary for the date range', async () => {
    const res = await request(createApp()).get('/api/v1/business/summary?start_date=2026-11-01&end_date=2026-11-21')
      .set(bearer(USER_A, 'grameen_business_tenant'));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ businesses: [], totals: {} });
    expect(OwnerSummaryModel.summary).toHaveBeenCalledWith(TENANT_A, { start: '2026-11-01', end: '2026-11-21' });
  });

  it('a platform admin may read it; a support role and other roles get 403', async () => {
    const app = createApp();
    expect((await request(app).get('/api/v1/business/summary').set(bearer(USER_A, 'admin'))).status).toBe(200);
    expect((await request(app).get('/api/v1/business/summary').set(bearer(USER_A, 'grameen_bazaar_support'))).status).toBe(403);
    expect((await request(app).get('/api/v1/business/summary').set(bearer(USER_A, 'customer'))).status).toBe(403);
    expect(OwnerSummaryModel.summary).toHaveBeenCalledTimes(1);
  });

  it('bad dates are a 400 from the model, not a 500', async () => {
    OwnerSummaryModel.summary.mockRejectedValue(Object.assign(new Error('তারিখ অবৈধ'), { statusCode: 400 }));
    const res = await request(createApp()).get('/api/v1/business/summary?start_date=nope').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(res.status).toBe(400);
  });
});

/**
 * Accounting slice 3: ledger reports model + endpoints.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const LedgerReportModel = require('../src/models/LedgerReportModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');
const BIZ = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0'; // the active business (Phase 1)
const SCOPE = { tenantUuid: TENANT_A, businessUuid: BIZ };
const BusinessScope = require('../src/utils/businessScope');
// Phase 1: the API resolves the active business; these tests are about the endpoints, not that lookup.
beforeEach(() => { jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ); });

const owner = () => bearer(USER_A, 'grameen_business_tenant');
const ACCOUNT = '11111111-1111-4111-8111-111111111111';

const accRow = (code, type, over = {}) => ({
  account_uuid: `u-${code}`, account_code: code, account_name: `A${code}`, account_type: type,
  account_category: null, opening_balance: '0.00', before_debit: '0', before_credit: '0', debit: '0', credit: '0', ...over,
});

describe('LedgerReportModel', () => {
  afterEach(() => pool.query.mockReset());

  it('trial balance: sums posted ledger rows per account for the tenant, split at the start date', async () => {
    pool.query.mockResolvedValue({ rows: [
      accRow('1000', 'asset', { opening_balance: '500.00', debit: '300.00' }),
      accRow('4000', 'revenue', { credit: '300.00' }),
      accRow('3000', 'equity', { opening_balance: '500.00' }),
    ] });
    const tb = await LedgerReportModel.trialBalance(SCOPE, { start: '2026-11-01', end: '2026-11-30' });
    const [sql, params] = pool.query.mock.calls[0];
    expect(params).toEqual([TENANT_A, '2026-11-01', '2026-11-30', BIZ]);
    expect(String(sql)).toMatch(/FROM finance\.chart_of_accounts/);
    expect(String(sql)).toMatch(/finance\.general_ledger/);
    expect(String(sql)).toMatch(/a\.tenant_uuid\s*=\s*\$1/);
    expect(String(sql)).toMatch(/gl\.tenant_uuid\s*=\s*a\.tenant_uuid/);
    expect(tb.balanced).toBe(true);
    expect(tb.totals.closing_debit).toBe(800);
    expect(tb).toMatchObject({ start: '2026-11-01', end: '2026-11-30' });
  });

  it('profit and loss uses the period movement only', async () => {
    pool.query.mockResolvedValue({ rows: [
      accRow('4000', 'revenue', { before_credit: '999', credit: '1000' }),
      accRow('5000', 'expense', { account_category: 'cogs', debit: '600' }),
      accRow('5100', 'expense', { debit: '75' }),
    ] });
    const pl = await LedgerReportModel.profitAndLoss(SCOPE, { start: '2026-11-01', end: '2026-11-30' });
    expect(pl.net_profit).toBe(325);
    expect(pl.period).toEqual({ start_date: '2026-11-01', end_date: '2026-11-30' });
  });

  it('balance sheet counts everything up to and including the date', async () => {
    pool.query.mockResolvedValue({ rows: [
      accRow('1000', 'asset', { before_debit: '100' }),
      accRow('4000', 'revenue', { before_credit: '100' }),
    ] });
    const bs = await LedgerReportModel.balanceSheet(SCOPE, { asOf: '2026-11-20' });
    const [, params] = pool.query.mock.calls[0];
    // Movement before the day after = everything up to the date.
    expect(params).toEqual([TENANT_A, '2026-11-21', '2026-11-20', BIZ]);
    expect(bs.balanced).toBe(true);
    expect(bs.as_of_date).toBe('2026-11-20');
  });

  it('balance sheet date rolls over months and years', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await LedgerReportModel.balanceSheet(SCOPE, { asOf: '2026-12-31' });
    expect(pool.query.mock.calls[0][1][1]).toBe('2027-01-01');
  });

  it('account statement: the account must be this tenant\'s, lines come with a running balance', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [accRow('1000', 'asset', { account_uuid: ACCOUNT, opening_balance: '500', before_debit: '50', before_credit: '0' })] })
      .mockResolvedValueOnce({ rows: [
        { date: '2026-11-02', entry_number: 'JE-202611-0001', description: 'বিক্রয়', debit: '100.00', credit: '0.00', created_at: '2026-11-02T04:00:00Z' },
      ] });
    const st = await LedgerReportModel.accountStatement(SCOPE, ACCOUNT, { start: '2026-11-01', end: '2026-11-30' });
    const [sql1, p1] = pool.query.mock.calls[0];
    expect(String(sql1)).toMatch(/a\.tenant_uuid\s*=\s*\$1/);
    expect(p1).toEqual([TENANT_A, ACCOUNT, '2026-11-01', BIZ]);
    const [sql2, p2] = pool.query.mock.calls[1];
    expect(String(sql2)).toMatch(/transaction_date::text/);
    expect(p2).toEqual([TENANT_A, ACCOUNT, '2026-11-01', '2026-11-30', BIZ]);
    expect(st.opening).toBe(550);
    expect(st.closing).toBe(650);
    expect(st.lines[0].balance).toBe(650);
  });

  it('account statement: an unknown or foreign account is a 404, a malformed id a 400', async () => {
    pool.query.mockResolvedValueOnce({ rows: [] });
    await expect(LedgerReportModel.accountStatement(SCOPE, ACCOUNT, {})).rejects.toMatchObject({ statusCode: 404 });
    await expect(LedgerReportModel.accountStatement(SCOPE, 'nope', {})).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: bad dates never reach the database', async () => {
    await expect(LedgerReportModel.trialBalance(SCOPE, { start: '2026-13-01' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(LedgerReportModel.profitAndLoss(SCOPE, { start: '2026-11-30', end: '2026-11-01' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(LedgerReportModel.balanceSheet(SCOPE, { asOf: 'yesterday' })).rejects.toMatchObject({ statusCode: 400 });
    expect(pool.query).not.toHaveBeenCalled();
  });
});

describe('GET /api/v1/finance/reports/*', () => {
  let app;
  beforeEach(() => {
    app = createApp();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null); // plan-mode business: plan features only
    jest.spyOn(LedgerReportModel, 'trialBalance').mockResolvedValue({ balanced: true });
    jest.spyOn(LedgerReportModel, 'profitAndLoss').mockResolvedValue({ net_profit: 5 });
    jest.spyOn(LedgerReportModel, 'balanceSheet').mockResolvedValue({ balanced: true });
    jest.spyOn(LedgerReportModel, 'accountStatement').mockResolvedValue({ closing: 7 });
  });
  afterEach(() => jest.restoreAllMocks());

  it('needs a login', async () => {
    for (const path of ['trial-balance', 'profit-loss', 'balance-sheet']) {
      expect((await request(app).get(`/api/v1/finance/reports/${path}`)).status).toBe(401);
    }
    expect((await request(app).get(`/api/v1/finance/accounts/${ACCOUNT}/statement`)).status).toBe(401);
  });

  it('trial balance and P&L for the asked range, for the caller\'s tenant', async () => {
    let res = await request(app).get('/api/v1/finance/reports/trial-balance?start_date=2026-11-01&end_date=2026-11-30').set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data.balanced).toBe(true);
    expect(LedgerReportModel.trialBalance).toHaveBeenCalledWith(SCOPE, { start: '2026-11-01', end: '2026-11-30' });

    res = await request(app).get('/api/v1/finance/reports/profit-loss?start_date=2026-11-01').set(owner());
    expect(res.body.data.net_profit).toBe(5);
    expect(LedgerReportModel.profitAndLoss).toHaveBeenCalledWith(SCOPE, { start: '2026-11-01', end: undefined });
  });

  it('balance sheet as of a date', async () => {
    const res = await request(app).get('/api/v1/finance/reports/balance-sheet?as_of_date=2026-11-20').set(owner());
    expect(res.status).toBe(200);
    expect(LedgerReportModel.balanceSheet).toHaveBeenCalledWith(SCOPE, { asOf: '2026-11-20' });
  });

  it('account statement for one account', async () => {
    const res = await request(app).get(`/api/v1/finance/accounts/${ACCOUNT}/statement?start_date=2026-11-01&end_date=2026-11-30`).set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data.closing).toBe(7);
    expect(LedgerReportModel.accountStatement).toHaveBeenCalledWith(SCOPE, ACCOUNT, { start: '2026-11-01', end: '2026-11-30' });
  });

  it('passes model errors through with their status and message', async () => {
    LedgerReportModel.accountStatement.mockRejectedValue(Object.assign(new Error('অ্যাকাউন্ট পাওয়া যায়নি'), { statusCode: 404 }));
    const res = await request(app).get(`/api/v1/finance/accounts/${ACCOUNT}/statement`).set(owner());
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('অ্যাকাউন্ট পাওয়া যায়নি');
  });

  it('is locked for a plan without accounting', async () => {
    PlanModel.getForTenant.mockResolvedValue({ code: 'dokandar', features: ['marketplace', 'pos', 'khata', 'inventory', 'reports'], limits: {} });
    const res = await request(app).get('/api/v1/finance/reports/trial-balance').set(owner());
    expect(res.status).toBe(403);
    expect(LedgerReportModel.trialBalance).not.toHaveBeenCalled();
  });
});

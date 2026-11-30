/**
 * Cash book endpoint + model (S3 slice 4).
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const CashBookModel = require('../src/models/CashBookModel');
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

describe('CashBookModel.load', () => {
  afterEach(() => pool.query.mockReset());

  const row = (over) => ({ date: '2026-11-01', method: 'cash', kind: 'sale', ref: 'ORD-1', description: '', in: '100.00', out: '0', created_at: '2026-11-01T10:00:00Z', ...over });

  it('reads every real money source for the tenant only, and builds the book', async () => {
    pool.query.mockResolvedValue({ rows: [
      row({ in: '1000.00' }),
      row({ kind: 'expense', ref: 'EXP-1', in: '0', out: '300.00', date: '2026-11-02' }),
    ], rowCount: 2 });
    const book = await CashBookModel.load(SCOPE, { start: '2026-11-01', end: '2026-11-30' });

    const [sql, params] = pool.query.mock.calls[0];
    expect(params[0]).toBe(TENANT_A);
    const text = String(sql);
    expect(text).toMatch(/FROM sales\.orders/);
    expect(text).toMatch(/FROM sales\.returns/);
    expect(text).toMatch(/FROM finance\.payments/);
    expect(text).toMatch(/FROM finance\.expenses/);
    expect(text.match(/tenant_uuid\s*=\s*\$1/g).length).toBeGreaterThanOrEqual(4);
    expect(text).toMatch(/status\s*(<>|!=)\s*'cancelled'|status NOT IN/);
    expect(book.totals).toEqual({ opening: 0, in: 1000, out: 300, closing: 700 });
    expect(book.byMethod.cash.closing).toBe(700);
  });

  it('turns free-text sale methods into method types and drops credit sales', async () => {
    pool.query.mockResolvedValue({ rows: [
      row({ method: 'bkash', in: '50' }),
      row({ method: 'halkhata', in: '999' }),
    ], rowCount: 2 });
    const book = await CashBookModel.load(SCOPE, { start: '2026-11-01', end: '2026-11-30' });
    expect(book.byMethod).toEqual({ mobile_banking: { opening: 0, in: 50, out: 0, closing: 50 } });
  });

  it('GUARD: refuses bad dates, a reversed range and an unknown method', async () => {
    await expect(CashBookModel.load(SCOPE, { start: 'x', end: '2026-11-30' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(CashBookModel.load(SCOPE, { start: '2026-12-01', end: '2026-11-01' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(CashBookModel.load(SCOPE, { start: '2026-11-01', end: '2026-11-30', method: 'bitcoin' })).rejects.toMatchObject({ statusCode: 400 });
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('defaults to the current month in Dhaka when no dates are given', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    const book = await CashBookModel.load(SCOPE, {});
    expect(book.start).toMatch(/^\d{4}-\d{2}-01$/);
    expect(book.end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('GET /api/v1/finance/cash-book', () => {
  let app;
  beforeEach(() => {
    app = createApp();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(CashBookModel, 'load').mockResolvedValue({ rows: [], totals: { opening: 0, in: 0, out: 0, closing: 0 } });
  });
  afterEach(() => jest.restoreAllMocks());

  it('needs a login', async () => {
    expect((await request(app).get('/api/v1/finance/cash-book')).status).toBe(401);
  });

  it("serves the caller's tenant book for the asked range", async () => {
    const res = await request(app).get('/api/v1/finance/cash-book?start_date=2026-11-01&end_date=2026-11-30&method=cash').set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data.totals.closing).toBe(0);
    expect(CashBookModel.load).toHaveBeenCalledWith(SCOPE, { start: '2026-11-01', end: '2026-11-30', method: 'cash' });
  });

  it('passes model errors through with their status', async () => {
    CashBookModel.load.mockRejectedValue(Object.assign(new Error('তারিখ অবৈধ'), { statusCode: 400 }));
    const res = await request(app).get('/api/v1/finance/cash-book').set(owner());
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('তারিখ অবৈধ');
  });
});

/**
 * Dashboard summary (GET /api/v1/reports/dashboard) answered 500 on the real DB:
 * the low-stock count used `COUNT(DISTINCT x FILTER (...))`, which is a PostgreSQL syntax error.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const ReportModel = require('../src/models/ReportModel');
const { todayInDhaka } = require('../src/warranty/warrantyRules');
const { TENANT_A } = require('./helpers/auth');
const BIZ_T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S_T = { tenantUuid: TENANT_A, businessUuid: BIZ_T };

const sqlOf = (re) => pool.query.mock.calls.map(([sql, params]) => ({ sql: String(sql), params })).find((c) => re.test(c.sql));

describe('ReportModel.getDashboard', () => {
  beforeEach(() => pool.query.mockResolvedValue({ rows: [{}], rowCount: 1 }));
  afterEach(() => pool.query.mockReset());

  it('puts FILTER after the aggregate (valid PostgreSQL), never inside COUNT(DISTINCT ...)', async () => {
    await ReportModel.getDashboard(S_T);
    const stock = sqlOf(/low_stock_items/).sql;
    expect(stock).not.toMatch(/COUNT\(DISTINCT[^)]*FILTER/);
    expect(stock).toMatch(/COUNT\(DISTINCT p\.product_uuid\)\s+FILTER\s*\(WHERE/);
  });

  it("counts today's sales for today in Dhaka, not the database server's date", async () => {
    await ReportModel.getDashboard(S_T);
    const today = sqlOf(/today_sales/);
    expect(today.sql).not.toMatch(/CURRENT_DATE/);
    expect(today.params).toEqual([TENANT_A, todayInDhaka(), BIZ_T]);
  });

  it('returns sale dates as text so they do not shift a day in JSON', async () => {
    await ReportModel.getDashboard(S_T);
    expect(sqlOf(/recent|ORDER BY o\.created_at/).sql).toMatch(/o\.order_date::text AS order_date/);
  });

  it('maps the numbers', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ today_sales: '15000.00', today_transactions: 1 }] })
      .mockResolvedValueOnce({ rows: [{ halkhata_due: '0' }] })
      .mockResolvedValueOnce({ rows: [{ stock_items: 1, low_stock_items: 1 }] })
      .mockResolvedValueOnce({ rows: [] });
    const d = await ReportModel.getDashboard(S_T);
    expect(d).toEqual({ today_sales: 15000, today_transactions: 1, halkhata_due: 0, stock_items: 1, low_stock_items: 1, recent_sales: [] });
  });
});

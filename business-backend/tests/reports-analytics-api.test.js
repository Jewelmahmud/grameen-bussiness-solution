jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const pool = require('../src/config/database');
const ReportModel = require('../src/models/ReportModel');
const reportRules = require('../src/reports/reportRules');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };

describe('Phase 5 Item 9: Pure reportRules', () => {
  it('computes previousPeriodRange with equal inclusive day span', () => {
    expect(reportRules.previousPeriodRange('2026-11-01', '2026-11-30')).toEqual({
      startDate: '2026-10-02',
      endDate: '2026-10-31',
    });
  });

  it('fills missing days cleanly in Dhaka chronological order', () => {
    const series = reportRules.fillDailySeries({
      endDate: '2026-11-26',
      days: 3,
      salesRows: [{ date: '2026-11-26', sales: '1500.00', orders: 2 }],
      purchaseRows: [{ date: '2026-11-25', purchases: '800.00' }],
    });
    expect(series).toHaveLength(3);
    expect(series.map((s) => s.date)).toEqual(['2026-11-24', '2026-11-25', '2026-11-26']);
    expect(series[0]).toMatchObject({ date: '2026-11-24', sales: 0, purchases: 0, orders: 0 });
    expect(series[1]).toMatchObject({ date: '2026-11-25', sales: 0, purchases: 800 });
    expect(series[2]).toMatchObject({ date: '2026-11-26', sales: 1500, purchases: 0, orders: 2 });
  });

  it('growthPct returns 0 when both are 0, null when previous=0 and current>0, else rounded pct', () => {
    expect(reportRules.growthPct(0, 0)).toBe(0);
    expect(reportRules.growthPct(500, 0)).toBeNull();
    expect(reportRules.growthPct(125, 100)).toBe(25);
    expect(reportRules.growthPct(75, 100)).toBe(-25);
  });
});

describe('Phase 5 Item 9: Fixed ReportModel SQL (no oi.cost_price, no double-count, business_uuid scoped)', () => {
  beforeEach(() => pool.query.mockResolvedValue({ rows: [], rowCount: 0 }));
  afterEach(() => pool.query.mockReset());

  it('getProfitAndLoss never uses oi.cost_price or oi.total_price and scopes every query by business_uuid', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ revenue: '2000', total_discount: '50', total_tax: '0', order_count: 1 }] })
      .mockResolvedValueOnce({ rows: [{ cogs: '1200' }] })
      .mockResolvedValueOnce({ rows: [{ total_expenses: '300', expense_count: 1 }] })
      .mockResolvedValueOnce({ rows: [] });

    const pl = await ReportModel.getProfitAndLoss(SCOPE_A, { startDate: '2026-11-01', endDate: '2026-11-26' });
    const sqls = pool.query.mock.calls.map(([sql]) => String(sql));
    sqls.forEach((sql) => {
      expect(sql).not.toMatch(/oi\.cost_price/i);
      expect(sql).not.toMatch(/oi\.total_price/i);
      expect(sql).toMatch(/business_uuid/i);
    });
    expect(pl.gross_profit).toBe(800);
    expect(pl.net_profit).toBe(500);
  });

  it('getSalesReport returns summary, time_series (::text dates), by_product, by_category, by_payment_method without double counting', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ revenue: '1000', order_count: 2, total_discount: '0', total_tax: '0' }] })
      .mockResolvedValueOnce({ rows: [{ period: '2026-11-26', order_count: 2, revenue: '1000' }] })
      .mockResolvedValueOnce({ rows: [{ product_name: 'Phone', category_name: 'Electronics', qty_sold: '2', revenue: '1000', cost: '700' }] })
      .mockResolvedValueOnce({ rows: [{ category: 'Electronics', sales: '1000', orders: 2 }] })
      .mockResolvedValueOnce({ rows: [{ method: 'cash', amount: '1000', orders: 2 }] });

    const rep = await ReportModel.getSalesReport(SCOPE_A, { startDate: '2026-11-01', endDate: '2026-11-26', groupBy: 'day' });
    const sqls = pool.query.mock.calls.map(([sql]) => String(sql));
    sqls.forEach((sql) => {
      expect(sql).not.toMatch(/oi\.cost_price/i);
      expect(sql).not.toMatch(/oi\.total_price/i);
      expect(sql).toMatch(/business_uuid/i);
    });
    expect(sqls[1]).toMatch(/::text\s+AS\s+period/i);
    expect(rep.summary).toMatchObject({ total_sales: 1000, total_orders: 2, average_order_value: 500 });
    expect(rep.by_category[0]).toMatchObject({ category: 'Electronics', sales: 1000 });
    expect(rep.by_payment_method[0]).toMatchObject({ method: 'cash', amount: 1000 });
  });

  it('getInventoryValuation scopes by business_uuid and computes stock counts + category breakdown', async () => {
    pool.query.mockResolvedValueOnce({
      rows: [
        { product_uuid: 'p-1', product_name: 'Item A', sku: 'A', category_name: 'Cat1', stock_qty: '10', alert_quantity: 5, unit_cost: '100', total_value: '1000' },
        { product_uuid: 'p-2', product_name: 'Item B', sku: 'B', category_name: 'Cat1', stock_qty: '2', alert_quantity: 5, unit_cost: '50', total_value: '100' },
        { product_uuid: 'p-3', product_name: 'Item C', sku: 'C', category_name: null, stock_qty: '0', alert_quantity: 5, unit_cost: '25', total_value: '0' },
      ],
    });

    const val = await ReportModel.getInventoryValuation(SCOPE_A);
    expect(String(pool.query.mock.calls[0][0])).toMatch(/business_uuid/i);
    expect(val.total_value).toBe(1100);
    expect(val.in_stock_count).toBe(1);
    expect(val.low_stock_count).toBe(1);
    expect(val.out_of_stock_count).toBe(1);
    expect(val.products).toHaveLength(2);
  });

  it('getDashboardCharts returns 7-day padded sales_vs_purchases, categories, top_products, low_stock_products, stock_summary', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ date: '2026-11-26', sales: '5000', orders: 1 }] })
      .mockResolvedValueOnce({ rows: [{ date: '2026-11-26', purchases: '3000' }] })
      .mockResolvedValueOnce({ rows: [{ name: 'Electronics', count: 4 }] })
      .mockResolvedValueOnce({ rows: [{ name: 'Router', stock_qty: '5', unit_cost: '1000', value: '5000' }] })
      .mockResolvedValueOnce({ rows: [{ product_uuid: 'p-2', name: 'Cable', available_quantity: '2', alert_quantity: 5 }] })
      .mockResolvedValueOnce({ rows: [{ total_products: 5, in_stock: 3, low_stock: 1, out_of_stock: 1 }] });

    const charts = await ReportModel.getDashboardCharts(SCOPE_A, { days: 7 });
    expect(charts.sales_vs_purchases).toHaveLength(7);
    expect(charts.categories[0]).toMatchObject({ name: 'Electronics', count: 4 });
    expect(charts.top_products[0]).toMatchObject({ name: 'Router', value: 5000 });
    expect(charts.stock_summary).toMatchObject({ in_stock: 3, low_stock: 1, out_of_stock: 1, utilization_pct: 80 });
  });
});

describe('Phase 5 Item 9: /api/v1/reports endpoints', () => {
  const app = createApp();
  afterEach(() => jest.restoreAllMocks());

  it('GET /reports/dashboard-charts and /reports/analysis use active business scope', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({
      code: 'dokandar',
      features: ['reports'],
      limits: {},
    });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    const chartSpy = jest.spyOn(ReportModel, 'getDashboardCharts').mockResolvedValue({
      sales_vs_purchases: [],
      categories: [],
      top_products: [],
      low_stock_products: [],
      stock_summary: { total_products: 0, in_stock: 0, low_stock: 0, out_of_stock: 0, utilization_pct: 0 },
    });
    const analysisSpy = jest.spyOn(ReportModel, 'getBusinessAnalysis').mockResolvedValue({
      period: { start_date: '2026-11-01', end_date: '2026-11-26' },
      metrics: { total_revenue: 0, total_cogs: 0, gross_profit: 0, total_expenses: 0, net_profit: 0 },
    });

    const cRes = await request(app)
      .get('/api/v1/reports/dashboard-charts?days=7')
      .set(bearer(USER_A, 'grameen_business_tenant'))
      .set('X-Business-Id', BIZ_A);
    expect(cRes.status).toBe(200);
    expect(chartSpy).toHaveBeenCalledWith(SCOPE_A, { days: 7 });

    const aRes = await request(app)
      .get('/api/v1/reports/analysis?start_date=2026-11-01&end_date=2026-11-26')
      .set(bearer(USER_A, 'grameen_business_tenant'))
      .set('X-Business-Id', BIZ_A);
    expect(aRes.status).toBe(200);
    expect(analysisSpy).toHaveBeenCalledWith(SCOPE_A, { startDate: '2026-11-01', endDate: '2026-11-26' });
  });
});

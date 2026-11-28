jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const ReportModel = require('../src/models/ReportModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';

describe('Phase 5 Item 9 Part 2: Profitability, Branch Reports & Global Search', () => {
  const app = createApp();
  const token = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue({ tenantUuid: TENANT_A, businessUuid: BIZ_A });
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'byabshayi', features: ['reports'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  });

  test('GET /api/v1/reports/profitability returns product & category margins', async () => {
    jest.spyOn(ReportModel, 'getProfitabilityReport').mockResolvedValue({
      summary: { revenue: 10000, cogs: 6000, gross_profit: 4000, margin_pct: 40 },
      by_product: [{ product_name: 'Phone X1', revenue: 10000, cogs: 6000, gross_profit: 4000, margin_pct: 40 }],
    });

    const res = await request(app).get('/api/v1/reports/profitability').set(token);
    expect(res.status).toBe(200);
    expect(res.body.data.summary.margin_pct).toBe(40);
  });

  test('GET /api/v1/reports/branches returns branch-wise comparison', async () => {
    jest.spyOn(ReportModel, 'getBranchComparison').mockResolvedValue({
      branches: [{ branch_name: 'প্রধান শাখা', sales_total: 25000, order_count: 12 }],
    });

    const res = await request(app).get('/api/v1/reports/branches').set(token);
    expect(res.status).toBe(200);
    expect(res.body.data.branches).toHaveLength(1);
  });

  test('GET /api/v1/reports/search returns cross-module results', async () => {
    jest.spyOn(ReportModel, 'globalSearch').mockResolvedValue({
      query: 'phone',
      products: [{ product_uuid: 'p1', name: 'Test Phone X1' }],
      customers: [],
      suppliers: [],
      orders: [],
    });

    const res = await request(app).get('/api/v1/reports/search?q=phone').set(token);
    expect(res.status).toBe(200);
    expect(res.body.data.products).toHaveLength(1);
  });
});

jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SalesDocModel = require('../src/models/SalesDocModel');
const TdsModel = require('../src/models/TdsModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { computeTds, planTdsDeduction } = require('../src/finance/tdsRules');
const { planPartialDelivery } = require('../src/sales/salesDocRules');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const ORDER_1 = '01111111-1111-4111-8111-111111111111';
const PROD_1 = 'p1111111-1111-4111-8111-111111111111';
const TDS_1 = 'td111111-1111-4111-8111-111111111111';

describe('TDS & Partial Delivery pure rules', () => {
  test('computeTds and planTdsDeduction calculate NBR withholding accurately', () => {
    expect(computeTds(10000, 5)).toEqual({ baseAmount: 10000, tdsRate: 5, tdsAmount: 500, netPayable: 9500 });
    const plan = planTdsDeduction({
      section_code: 'SEC_52',
      party_type: 'supplier',
      party_name: 'ABC Suppliers',
      party_tin: '123456789012',
      base_amount: 20000,
      tds_rate: 3,
      deduction_date: '2026-11-28',
    });
    expect(plan.tdsAmount).toBe(600);
    expect(() => planTdsDeduction({ party_name: 'Bad', base_amount: -100, tds_rate: 5 })).toThrow();
    expect(() => planTdsDeduction({ party_name: 'Bad', base_amount: 100, tds_rate: 150 })).toThrow();
  });

  test('planPartialDelivery enforces remaining deliverable quantity', () => {
    const planned = planPartialDelivery({
      orderedItems: [{ product_uuid: PROD_1, product_name: 'Phone', quantity: 10 }],
      alreadyDelivered: { [PROD_1]: 4 },
      requestedItems: [{ product_uuid: PROD_1, quantity: 6 }],
    });
    expect(planned).toEqual([{ product_uuid: PROD_1, product_name: 'Phone', quantity: 6 }]);

    expect(() => planPartialDelivery({
      orderedItems: [{ product_uuid: PROD_1, product_name: 'Phone', quantity: 10 }],
      alreadyDelivered: { [PROD_1]: 4 },
      requestedItems: [{ product_uuid: PROD_1, quantity: 7 }],
    })).toThrow();
  });
});

describe('Proforma, Partial Deliveries & TDS HTTP routes', () => {
  const app = createApp();
  const token = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(TenantContext, 'resolve').mockResolvedValue({ tenantUuid: TENANT_A, businessUuid: BIZ_A, userUuid: USER_A, role: 'owner', member: null });
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue({ tenantUuid: TENANT_A, businessUuid: BIZ_A });
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'byabshayi', features: ['sales', 'reports'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  });

  test('GET & POST /api/v1/sales/proformas and partial deliveries', async () => {
    jest.spyOn(SalesDocModel, 'listProformas').mockResolvedValue([{ order_uuid: ORDER_1, order_number: 'PRO-202611-0001' }]);
    jest.spyOn(SalesDocModel, 'createProforma').mockResolvedValue({ order_uuid: ORDER_1, order_number: 'PRO-202611-0001', sale_type: 'proforma' });
    jest.spyOn(SalesDocModel, 'listDeliveries').mockResolvedValue({ order_uuid: ORDER_1, items: [], challans: [] });
    jest.spyOn(SalesDocModel, 'createPartialDelivery').mockResolvedValue({ challan_number: 'CHN-202611-0001', items: [{ product_uuid: PROD_1, quantity: 3 }] });

    const listRes = await request(app).get('/api/v1/sales/proformas').set(token);
    expect(listRes.status).toBe(200);

    const createRes = await request(app).post('/api/v1/sales/proformas').set(token).send({ items: [{ product_uuid: PROD_1, quantity: 2, unit_price: 500 }] });
    expect(createRes.status).toBe(201);

    const delList = await request(app).get(`/api/v1/sales/${ORDER_1}/deliveries`).set(token);
    expect(delList.status).toBe(200);

    const delCreate = await request(app).post(`/api/v1/sales/${ORDER_1}/deliveries`).set(token).send({ items: [{ product_uuid: PROD_1, quantity: 3 }] });
    expect(delCreate.status).toBe(201);
  });

  test('GET/POST /api/v1/reports/tds and PATCH deposit', async () => {
    jest.spyOn(TdsModel, 'list').mockResolvedValue({ summary: { total_tds: 600, deposited: 0, pending: 600 }, items: [] });
    jest.spyOn(TdsModel, 'create').mockResolvedValue({ tds_uuid: TDS_1, certificate_number: 'TDS-202611-0001', tds_amount: 600 });
    jest.spyOn(TdsModel, 'markDeposited').mockResolvedValue({ tds_uuid: TDS_1, status: 'deposited', challan_number: 'TR-9988' });

    const listRes = await request(app).get('/api/v1/reports/tds').set(token);
    expect(listRes.status).toBe(200);

    const createRes = await request(app).post('/api/v1/reports/tds').set(token).send({
      party_name: 'ABC Suppliers', base_amount: 20000, tds_rate: 3, section_code: 'SEC_52',
    });
    expect(createRes.status).toBe(201);

    const depRes = await request(app).patch(`/api/v1/reports/tds/${TDS_1}/deposit`).set(token).send({ challan_number: 'TR-9988' });
    expect(depRes.status).toBe(200);
    expect(depRes.body.data.status).toBe('deposited');
  });
});

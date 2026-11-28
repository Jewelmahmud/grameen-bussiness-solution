jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const pool = require('../src/config/database');
const salesDocRules = require('../src/sales/salesDocRules');
const SalesDocModel = require('../src/models/SalesDocModel');
const SaleModel = require('../src/models/SaleModel');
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
const PROD_1 = 'd1111111-1111-4111-8111-111111111111';
const QTN_1 = 'e1111111-1111-4111-8111-111111111111';

afterEach(() => jest.restoreAllMocks());

describe('salesDocRules', () => {
  it('buildChallanDocument omits prices and totals Delivered Quantities', () => {
    const challan = salesDocRules.buildChallanDocument({
      business: { business_name: 'গ্রামীণ এন্টারপ্রাইজ', address: 'ঢাকা' },
      order: { order_uuid: QTN_1, order_number: 'POS-261126-0001', order_date: '2026-11-26', customer_name: 'করিম' },
      warehouse: { name: 'প্রধান গুদাম' },
      items: [
        { product_name: 'রড ১০ মিমি', sku: 'ROD-10', quantity: 5 },
        { product_name: 'সিমেন্ট', sku: 'CEM-1', quantity: 10 },
      ],
    });
    expect(challan.challan_number).toBe('CHN-261126-0001');
    expect(challan.total_quantity).toBe(15);
    expect(challan.items[0].unit_price).toBeUndefined();
  });
});

describe('SalesDocModel & Routes', () => {
  it('createQuotation writes pending quotation order without deducting stock', async () => {
    const client = fakeClient([
      [/FROM inventory\.warehouses/, [{ warehouse_uuid: WH_1 }]],
      [/pg_advisory_xact_lock/, [{}]],
      [/COUNT\(\*\)/, [{ cnt: '0' }]],
      [/FROM catalog\.products/, [{ product_uuid: PROD_1, name: 'রড' }]],
      [/INSERT INTO sales\.orders/, (p) => [{
        order_uuid: QTN_1, order_number: p[2], order_date: p[5], total_amount: p[9], status: 'pending', sale_type: 'quotation',
      }]],
      [/INSERT INTO sales\.order_items/, [{}]],
    ]);
    pool.connect = jest.fn().mockResolvedValue(client);

    const q = await SalesDocModel.createQuotation(SCOPE_A, {
      warehouse_uuid: WH_1,
      items: [{ productId: PROD_1, quantity: 2, unitPrice: 500 }],
      notes: 'দরপত্র',
    }, USER_A);

    expect(q.order_number).toMatch(/^QTN-\d{6}-0001$/);
    expect(q.sale_type).toBe('quotation');
    expect(client.find(/inventory\.stock/)).toHaveLength(0);
  });

  it('convertQuotation converts a pending quotation into a completed sale', async () => {
    const client = fakeClient([
      [/FROM sales\.orders/, [{
        order_uuid: QTN_1, order_number: 'QTN-202611-0001', warehouse_uuid: WH_1,
        discount_amount: '0', tax_amount: '0', status: 'pending', sale_type: 'quotation',
      }]],
      [/FROM sales\.order_items/, [{ product_uuid: PROD_1, quantity: '2', unit_price: '500', discount_amount: '0' }]],
      [/UPDATE sales\.orders/, [{ order_uuid: QTN_1, status: 'confirmed' }]],
    ]);
    pool.connect = jest.fn().mockResolvedValue(client);
    const createSaleSpy = jest.spyOn(SaleModel, 'createOrderIn').mockResolvedValue({
      order_uuid: '11111111-1111-4111-8111-111111111199',
      order_number: 'POS-261126-9999',
      total_amount: 1000,
    });

    const out = await SalesDocModel.convertQuotation(SCOPE_A, QTN_1, { payment_method: 'cash' }, USER_A);
    expect(out.order.order_number).toBe('POS-261126-9999');
    expect(createSaleSpy).toHaveBeenCalledWith(client, expect.objectContaining({
      deductInventory: true,
      paymentMethod: 'cash',
    }));
  });

  it('routes /sales/quotations and /sales/:orderUuid/challan return 200/201', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'dokandar', features: ['sales'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    jest.spyOn(SalesDocModel, 'listQuotations').mockResolvedValue([{ order_uuid: QTN_1, order_number: 'QTN-202611-0001' }]);
    jest.spyOn(SalesDocModel, 'getDeliveryChallan').mockResolvedValue({ challan_number: 'CHN-0001', items: [], total_quantity: 5 });

    const app = createApp();
    const qRes = await request(app).get('/api/v1/sales/quotations').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(qRes.status).toBe(200);
    expect(qRes.body.data).toHaveLength(1);

    const cRes = await request(app).get(`/api/v1/sales/${QTN_1}/challan`).set(bearer(USER_A, 'grameen_business_tenant'));
    expect(cRes.status).toBe(200);
    expect(cRes.body.data.challan_number).toBe('CHN-0001');
  });
});

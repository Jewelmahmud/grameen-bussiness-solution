/**
 * Phase 5 S1: salesperson on sales and documents; proformas and quotations check what they point at
 * (defect 2); a quotation becomes a sale once and atomically (defect 3); challans never deliver more
 * than was sold; document numbers do not collide between two businesses of one tenant.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const pool = require('../src/config/database');
const SaleModel = require('../src/models/SaleModel');
const SalesDocModel = require('../src/models/SalesDocModel');
const Salespeople = require('../src/sales/salespersons');
const { nextSalesNumber } = require('../src/sales/documentNumber');
const { planPartialDelivery } = require('../src/sales/salesDocRules');
const Bookkeeper = require('../src/finance/bookkeeper');
const SafeQuery = require('../src/utils/safeQuery');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ = 'b1111111-1111-4111-8111-111111111111';
const S = { tenantUuid: TENANT_A, businessUuid: BIZ };
const WH = 'a1111111-1111-4111-8111-111111111111';
const PROD = 'd1111111-1111-4111-8111-111111111111';
const PROD2 = 'd2222222-2222-4222-8222-222222222222';
const CUST = 'c1111111-1111-4111-8111-111111111111';
const MAN = 'e1111111-1111-4111-8111-111111111111';
const ORDER = 'f1111111-1111-4111-8111-111111111111';
const ITEM = { product_uuid: PROD, quantity: 2, unit_price: 500 };

const verbs = (client) => client.sqls().filter((s) => /^(BEGIN|COMMIT|ROLLBACK)$/.test(s));

/** A business that owns warehouse WH, product PROD and customer CUST, with salesperson MAN. */
const shop = (extra = []) => fakeClient([
  ...extra,
  [/FROM inventory\.warehouses/, (p) => (p.includes(WH) || p.length === 2 ? [{ warehouse_uuid: WH }] : [])],
  [/FROM catalog\.products/, (p) => (p.flat().includes(PROD) ? [{ product_uuid: PROD }] : [])],
  [/FROM sales\.tenant_customers/, (p) => (p.includes(CUST) ? [{ user_uuid: CUST }] : [])],
  [/FROM \( ?SELECT .* core\.tenant_members/, (p) => (p.includes(MAN) ? [{ uuid: MAN, name: 'রফিক' }] : [])],
  [/INSERT INTO sales\.orders/, (p) => [{ order_uuid: ORDER, order_number: p[2], total_amount: 1000, status: 'pending' }]],
  [/INSERT INTO sales\.order_items/, [{ id: 1 }]],
]);

afterEach(() => jest.restoreAllMocks());

describe('salespeople of a business', () => {
  it('are its active staff and employees', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ uuid: MAN, name: 'রফিক', kind: 'staff' }] });
    await expect(Salespeople.listSalespeople(S)).resolves.toEqual([{ uuid: MAN, name: 'রফিক', kind: 'staff' }]);
    const sql = spy.mock.calls[0][0].replace(/\s+/g, ' ');
    expect(sql).toContain('core.tenant_members');
    expect(sql).toContain('hr.employees');
    expect(sql).toContain("status = 'active'");
    expect(spy.mock.calls[0][1]).toEqual([TENANT_A, BIZ]);
  });

  it('are accepted only when they belong to the business', async () => {
    await expect(Salespeople.resolveSalesperson(shop(), S, null)).resolves.toBeNull();
    await expect(Salespeople.resolveSalesperson(shop(), S, MAN)).resolves.toEqual({ uuid: MAN, name: 'রফিক' });
    await expect(Salespeople.resolveSalesperson(shop(), S, CUST)).rejects.toMatchObject({ statusCode: 400 });
    await expect(Salespeople.resolveSalesperson(shop(), S, 'abc')).rejects.toMatchObject({ statusCode: 400 });
  });

  it('is saved on a sale with the name the database holds', async () => {
    jest.spyOn(Bookkeeper, 'recordSale').mockResolvedValue(null);
    const client = shop([[/FROM catalog\.products/, [{ product_uuid: PROD }]]]);
    pool.connect.mockResolvedValue(client);
    await SaleModel.createOrder({ ...S, items: [ITEM], salespersonUuid: MAN, salespersonName: 'মিথ্যা নাম' });
    const [insert] = client.find(/INSERT INTO sales\.orders/);
    expect(insert.sql).toContain('salesperson_uuid, salesperson_name');
    expect(insert.params.slice(-2)).toEqual([MAN, 'রফিক']);
  });

  it('who is unknown stops the sale before anything is written', async () => {
    const client = shop([[/FROM catalog\.products/, [{ product_uuid: PROD }]]]);
    pool.connect.mockResolvedValue(client);
    await expect(SaleModel.createOrder({ ...S, items: [ITEM], salespersonUuid: CUST })).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/INSERT/)).toHaveLength(0);
    expect(verbs(client)).toEqual(['BEGIN', 'ROLLBACK']);
  });
});

describe('proforma and quotation check what they point at (defect 2)', () => {
  const bad = [
    ['a product of another business', { items: [{ ...ITEM, product_uuid: PROD2 }] }],
    ['a customer of another business', { items: [ITEM], customer_uuid: MAN }],
    ['a warehouse of another business', { items: [ITEM], warehouse_uuid: MAN }],
    ['a customer id that is not an id', { items: [ITEM], customer_uuid: 'x' }],
  ];
  for (const method of ['createProforma', 'createQuotation']) {
    it.each(bad)(`${method} refuses %s`, async (_, data) => {
      const client = shop();
      pool.connect.mockResolvedValue(client);
      await expect(SalesDocModel[method](S, data, USER_A)).rejects.toMatchObject({ statusCode: 404 });
      expect(client.find(/INSERT/)).toHaveLength(0);
      expect(verbs(client)).toEqual(['BEGIN', 'ROLLBACK']);
    });

    it(`${method} saves the salesperson from the database`, async () => {
      const client = shop();
      pool.connect.mockResolvedValue(client);
      await SalesDocModel[method](S, { items: [ITEM], customer_uuid: CUST, salesperson_uuid: MAN, salesperson_name: 'ভুয়া' }, USER_A);
      const [insert] = client.find(/INSERT INTO sales\.orders/);
      expect(insert.params).toEqual(expect.arrayContaining([CUST, MAN, 'রফিক']));
      expect(insert.params).not.toContain('ভুয়া');
      expect(verbs(client)).toEqual(['BEGIN', 'COMMIT']);
    });
  }
});

describe('document numbers', () => {
  it('are counted over the whole tenant, because an order number is unique per tenant', async () => {
    const client = fakeClient([[/MAX\(/, [{ last: 7 }]]]);
    await expect(nextSalesNumber(client, TENANT_A, 'QTN', '202611')).resolves.toBe('QTN-202611-0008');
    expect(client.log[0].sql).toContain('pg_advisory_xact_lock');
    const [count] = client.find(/MAX\(/);
    expect(count.sql).not.toContain('business_uuid');
    expect(count.params).toEqual([TENANT_A, 'QTN-%']);
  });
});

describe('converting a quotation (defect 3)', () => {
  const quotation = (status = 'pending') => [
    [/FROM sales\.orders .*FOR UPDATE/, [{
      order_uuid: ORDER, order_number: 'QTN-202611-0001', warehouse_uuid: WH, customer_uuid: CUST,
      discount_amount: '0', tax_amount: '0', status, sale_type: 'quotation', salesperson_uuid: MAN,
    }]],
    [/FROM sales\.order_items/, [{ product_uuid: PROD, quantity: '2', unit_price: '500', discount_amount: '0' }]],
    [/core\.tenant_members/, [{ uuid: MAN, name: 'রফিক' }]],
  ];

  it('locks the quotation, makes the sale and marks it, in one transaction', async () => {
    const client = fakeClient(quotation());
    pool.connect.mockResolvedValue(client);
    const sale = jest.spyOn(SaleModel, 'createOrderIn').mockImplementation(async (c) => {
      await c.query('SALE WRITTEN');
      return { order_uuid: 'sale-1', order_number: 'POS-1' };
    });
    const out = await SalesDocModel.convertQuotation(S, ORDER, { payment_method: 'bkash' }, USER_A);
    expect(out.order.order_number).toBe('POS-1');
    expect(sale).toHaveBeenCalledWith(client, expect.objectContaining({
      deductInventory: true, paymentMethod: 'bkash', customerId: CUST, salespersonUuid: MAN,
    }));
    const order = client.sqls();
    expect(order[0]).toBe('BEGIN');
    expect(order[1]).toContain('FOR UPDATE');
    expect(order.indexOf('SALE WRITTEN')).toBeLessThan(order.findIndex((s) => s.startsWith('UPDATE sales.orders')));
    expect(order[order.length - 1]).toBe('COMMIT');
    expect(pool.connect).toHaveBeenCalledTimes(1);
  });

  it('cannot happen twice', async () => {
    const client = fakeClient(quotation('confirmed'));
    pool.connect.mockResolvedValue(client);
    const sale = jest.spyOn(SaleModel, 'createOrderIn');
    await expect(SalesDocModel.convertQuotation(S, ORDER, {}, USER_A)).rejects.toMatchObject({ statusCode: 409 });
    expect(sale).not.toHaveBeenCalled();
    expect(verbs(client)).toEqual(['BEGIN', 'ROLLBACK']);
  });

  it('leaves the quotation open when the sale fails', async () => {
    const client = fakeClient(quotation());
    pool.connect.mockResolvedValue(client);
    jest.spyOn(SaleModel, 'createOrderIn').mockRejectedValue(Object.assign(new Error('limit'), { statusCode: 400 }));
    await expect(SalesDocModel.convertQuotation(S, ORDER, {}, USER_A)).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^UPDATE sales\.orders/)).toHaveLength(0);
    expect(verbs(client)).toEqual(['BEGIN', 'ROLLBACK']);
  });
});

describe('delivery challans', () => {
  const ordered = [{ product_uuid: PROD, product_name: 'রড', quantity: 10 }];

  it('add two lines of one product together before checking what is left', () => {
    expect(() => planPartialDelivery({
      orderedItems: ordered, requestedItems: [{ product_uuid: PROD, quantity: 6 }, { product_uuid: PROD, quantity: 6 }],
    })).toThrow(/অবশিষ্ট/);
    expect(planPartialDelivery({
      orderedItems: ordered, requestedItems: [{ product_uuid: PROD, quantity: 4 }, { product_uuid: PROD, quantity: 6 }],
    })).toEqual([{ product_uuid: PROD, product_name: 'রড', quantity: 10 }]);
  });

  it.each([
    ['a quotation', { sale_type: 'quotation', status: 'pending' }],
    ['a sales order', { sale_type: 'sales_order', status: 'pending' }],
    ['a cancelled sale', { sale_type: 'pos', status: 'cancelled' }],
  ])('are not written for %s', async (_, order) => {
    const client = fakeClient([[/FROM sales\.orders .*FOR UPDATE/, [{ order_uuid: ORDER, ...order }]]]);
    pool.connect.mockResolvedValue(client);
    await expect(SalesDocModel.createPartialDelivery(S, ORDER, { items: [{ product_uuid: PROD, quantity: 1 }] }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/INSERT/)).toHaveLength(0);
  });
});

describe('routes', () => {
  const app = createApp();
  const token = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(S);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'byabshayi', features: ['sales', 'pos'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  });

  it('GET /sales/salespeople lists them', async () => {
    jest.spyOn(Salespeople, 'listSalespeople').mockResolvedValue([{ uuid: MAN, name: 'রফিক', kind: 'staff' }]);
    const res = await request(app).get('/api/v1/sales/salespeople').set(token);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });

  it('POST /sales/pos passes the salesperson on', async () => {
    const spy = jest.spyOn(SaleModel, 'createOrder').mockResolvedValue({ order_uuid: ORDER, total_amount: 1 });
    await request(app).post('/api/v1/sales/pos').set(token).send({ items: [ITEM], salesperson_uuid: MAN });
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ salespersonUuid: MAN }));
  });
});

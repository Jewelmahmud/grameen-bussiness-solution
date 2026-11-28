/**
 * Phase 5 S2: a sales order sells nothing until it is delivered. Each delivery makes a sale for exactly the
 * delivered quantities, writes the challan and moves the order, all in one transaction. The sales of all
 * deliveries add up to the order to the paisa.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const pool = require('../src/config/database');
const { planOrderDelivery, deliveryState, withSerials } = require('../src/sales/salesOrderRules');
const { computeTotals, round2 } = require('../src/sales/saleTotals');
const SaleModel = require('../src/models/SaleModel');
const SalesDocModel = require('../src/models/SalesDocModel');
const SalesOrderModel = require('../src/models/SalesOrderModel');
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
const P1 = 'd1111111-1111-4111-8111-111111111111';
const P2 = 'd2222222-2222-4222-8222-222222222222';
const CUST = 'c1111111-1111-4111-8111-111111111111';
const ORDER = 'f1111111-1111-4111-8111-111111111111';

afterEach(() => jest.restoreAllMocks());

// 3 x 33.33 (line discount 1) and 7 x 10.01, order discount 5, tax 7.77
const ORDER_ROW = { discount_amount: '5.00', tax_amount: '7.77', total_amount: '171.83' };
const LINES = [
  { product_uuid: P1, product_name: 'রড', quantity: '3', unit_price: '33.33', discount_amount: '1.00' },
  { product_uuid: P2, product_name: 'সিমেন্ট', quantity: '7', unit_price: '10.01', discount_amount: '0' },
];

/** The sale the server would make from a plan: same totals rule as every sale. */
const saleTotalOf = (plan) => computeTotals({
  items: plan.items.map((i, n) => SaleModel.normalizeItem(i, n)), discountAmount: plan.discountAmount, taxAmount: plan.taxAmount,
}).total;

function deliverAll(order, lines, steps) {
  const byProduct = {};
  return steps.map((requested) => {
    const plan = planOrderDelivery({ order, lines, delivered: { ...byProduct }, requested });
    requested.forEach((r) => { byProduct[r.product_uuid] = (byProduct[r.product_uuid] || 0) + r.quantity; });
    return plan;
  });
}

describe('planOrderDelivery', () => {
  it('splits an order so that the sales add up to it exactly', () => {
    const plans = deliverAll(ORDER_ROW, LINES, [
      [{ product_uuid: P1, quantity: 1 }, { product_uuid: P2, quantity: 3 }],
      [{ product_uuid: P1, quantity: 1 }],
      [{ product_uuid: P2, quantity: 4 }, { product_uuid: P1, quantity: 1 }],
    ]);
    expect(plans.map((p) => p.complete)).toEqual([false, false, true]);
    expect(round2(plans.reduce((s, p) => s + saleTotalOf(p), 0))).toBe(171.83);
    expect(round2(plans.reduce((s, p) => s + p.taxAmount - 0, 0))).toBeCloseTo(7.77, 1);
    plans.forEach((p) => {
      expect(p.discountAmount).toBeGreaterThanOrEqual(0);
      expect(p.taxAmount).toBeGreaterThanOrEqual(0);
      p.items.forEach((i) => expect(i.discount).toBeGreaterThanOrEqual(0));
    });
  });

  it.each([[1, 3], [3, 7], [2, 5]])('stays exact for any split (%i then the rest)', (a, b) => {
    const order = { discount_amount: '3.33', tax_amount: '1.11', total_amount: String(round2(3 * 33.33 - 1 + 70.07 - 3.33 + 1.11)) };
    const plans = deliverAll(order, LINES, [
      [{ product_uuid: P1, quantity: Math.min(a, 2) }, { product_uuid: P2, quantity: b - 1 }],
      [{ product_uuid: P1, quantity: 3 - Math.min(a, 2) }, { product_uuid: P2, quantity: 7 - (b - 1) }],
    ]);
    expect(round2(plans.reduce((s, p) => s + saleTotalOf(p), 0))).toBe(Number(order.total_amount));
  });

  it('takes the lines of one product in turn, each at its own price', () => {
    const lines = [
      { product_uuid: P1, product_name: 'রড', quantity: 2, unit_price: 100, discount_amount: 0 },
      { product_uuid: P1, product_name: 'রড', quantity: 2, unit_price: 90, discount_amount: 0 },
    ];
    const plan = planOrderDelivery({ order: {}, lines, delivered: { [P1]: 1 }, requested: [{ product_uuid: P1, quantity: 2 }] });
    expect(plan.items.map((i) => [i.quantity, i.unitPrice])).toEqual([[1, 100], [1, 90]]);
    expect(plan.challanItems).toEqual([{ product_uuid: P1, product_name: 'রড', quantity: 2 }]);
    expect(plan.total).toBe(190);
  });

  it('passes serial numbers to the lines they belong to', () => {
    const lines = [
      { product_uuid: P1, product_name: 'ফোন', quantity: 1, unit_price: 100 },
      { product_uuid: P1, product_name: 'ফোন', quantity: 1, unit_price: 90 },
    ];
    const serials = [{ serial_number: 'A' }, { serial_number: 'B' }];
    const plan = planOrderDelivery({ order: {}, lines, delivered: {}, requested: [{ product_uuid: P1, quantity: 2, serials }] });
    expect(plan.items.map((i) => i.serials)).toEqual([[serials[0]], [serials[1]]]);
    expect(withSerials([{ productId: P1, quantity: 1 }, { productId: P1, quantity: 1 }], { [P1]: serials }).map((i) => i.serials))
      .toEqual([[serials[0]], [serials[1]]]);
  });

  it('refuses more than is left, and an empty delivery', () => {
    expect(() => planOrderDelivery({ order: ORDER_ROW, lines: LINES, delivered: { [P1]: 3 }, requested: [{ product_uuid: P1, quantity: 1 }] }))
      .toThrow(/অবশিষ্ট/);
    expect(() => planOrderDelivery({ order: ORDER_ROW, lines: LINES, delivered: {}, requested: [] })).toThrow();
  });

  it('names the state of an order', () => {
    expect(deliveryState('pending', 10, 0)).toBe('open');
    expect(deliveryState('pending', 10, 4)).toBe('partial');
    expect(deliveryState('confirmed', 10, 10)).toBe('delivered');
    expect(deliveryState('cancelled', 10, 4)).toBe('cancelled');
  });
});

describe('SalesOrderModel', () => {
  const openOrder = (over = {}, delivered = []) => [
    [/FROM sales\.orders .*FOR UPDATE/, [{
      order_uuid: ORDER, order_number: 'SO-202611-0001', warehouse_uuid: WH, customer_uuid: CUST,
      status: 'pending', sale_type: 'sales_order', ...ORDER_ROW, ...over,
    }]],
    [/FROM sales\.order_items/, LINES],
    [/FROM sales\.delivery_challan_items/, delivered],
    [/COUNT\(\*\)/, [{ cnt: '0' }]],
    [/INSERT INTO sales\.delivery_challans/, [{ challan_uuid: 'ch', challan_number: 'CHN-202611-0001' }]],
  ];

  const fakeSale = () => jest.spyOn(SaleModel, 'createOrderIn').mockImplementation(async (c) => {
    await c.query('SALE WRITTEN');
    return { order_uuid: 'sale-1', order_number: 'POS-1', total_amount: 100 };
  });

  it('creates an order that touches no stock, money or books', async () => {
    const client = fakeClient([
      [/FROM inventory\.warehouses/, [{ warehouse_uuid: WH }]],
      [/FROM catalog\.products/, [{ product_uuid: P1 }]],
      [/INSERT INTO sales\.orders/, (p) => [{ order_uuid: ORDER, order_number: p[2], sale_type: p[6] }]],
    ]);
    pool.connect.mockResolvedValue(client);
    const order = await SalesOrderModel.create(S, { items: [{ product_uuid: P1, quantity: 2, unit_price: 100 }] }, USER_A);
    expect(order.order_number).toMatch(/^SO-\d{6}-0001$/);
    expect(order.sale_type).toBe('sales_order');
    expect(client.find(/inventory\.stock|finance\.|delivery_challan/)).toHaveLength(0);
  });

  it('delivers part: sale, stock, challan and order in one transaction', async () => {
    const client = fakeClient(openOrder());
    pool.connect.mockResolvedValue(client);
    const sale = fakeSale();
    const out = await SalesOrderModel.deliver(S, ORDER, {
      items: [{ product_uuid: P1, quantity: 1 }], payment_method: 'bkash', driver_name: 'জসিম',
    }, USER_A);
    expect(out.sale.order_number).toBe('POS-1');
    expect(out.challan.challan_number).toBe('CHN-202611-0001');
    expect(out.complete).toBe(false);
    expect(sale).toHaveBeenCalledWith(client, expect.objectContaining({
      deductInventory: true, status: 'completed', paymentMethod: 'bkash', customerId: CUST, warehouseUuid: WH, sourceOrderUuid: ORDER,
    }));
    const [challan] = client.find(/INSERT INTO sales\.delivery_challans/);
    expect(challan.sql).toContain('sale_order_uuid');
    expect(challan.params).toEqual(expect.arrayContaining([ORDER, 'sale-1', 'জসিম']));
    expect(client.find(/UPDATE sales\.orders SET status = 'confirmed'/)).toHaveLength(0);
    const sqls = client.sqls();
    expect(sqls[0]).toBe('BEGIN');
    expect(sqls[sqls.length - 1]).toBe('COMMIT');
    expect(pool.connect).toHaveBeenCalledTimes(1);
  });

  it('marks the order delivered with the last delivery', async () => {
    const client = fakeClient(openOrder({}, [{ product_uuid: P1, qty: '3' }, { product_uuid: P2, qty: '4' }]));
    pool.connect.mockResolvedValue(client);
    fakeSale();
    const out = await SalesOrderModel.deliver(S, ORDER, { items: [{ product_uuid: P2, quantity: 3 }] }, USER_A);
    expect(out.complete).toBe(true);
    expect(client.find(/UPDATE sales\.orders SET status = 'confirmed'/)).toHaveLength(1);
  });

  it.each([
    ['cancelled', 'cancelled'],
    ['already delivered', 'confirmed'],
  ])('refuses a delivery on a %s order', async (_, status) => {
    const client = fakeClient(openOrder({ status }));
    pool.connect.mockResolvedValue(client);
    const sale = fakeSale();
    await expect(SalesOrderModel.deliver(S, ORDER, { items: [{ product_uuid: P1, quantity: 1 }] }))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(sale).not.toHaveBeenCalled();
  });

  it('writes nothing when the sale is refused (a credit sale without a customer)', async () => {
    const client = fakeClient(openOrder({ customer_uuid: null }));
    pool.connect.mockResolvedValue(client);
    await expect(SalesOrderModel.deliver(S, ORDER, { items: [{ product_uuid: P1, quantity: 1 }], payment_method: 'halkhata' }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/INSERT/)).toHaveLength(0);
    expect(client.sqls()).toContain('ROLLBACK');
  });

  it('cancels what is not delivered, but not a delivered or cancelled order', async () => {
    const client = fakeClient(openOrder());
    pool.connect.mockResolvedValue(client);
    await SalesOrderModel.cancel(S, ORDER);
    expect(client.find(/UPDATE sales\.orders SET status = 'cancelled'/)).toHaveLength(1);
    const done = fakeClient(openOrder({ status: 'confirmed' }));
    pool.connect.mockResolvedValue(done);
    await expect(SalesOrderModel.cancel(S, ORDER)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('makes an order out of an open quotation and closes it, once', async () => {
    const client = fakeClient([]);
    pool.connect.mockResolvedValue(client);
    const open = jest.spyOn(SalesDocModel, 'openQuotationIn').mockResolvedValue({
      quotation: { order_number: 'QTN-1', customer_uuid: CUST, warehouse_uuid: WH, discount_amount: '5', tax_amount: '0', salesperson_uuid: null },
      items: [{ productId: P1, quantity: 2, unitPrice: 100, discount: 0 }],
    });
    const write = jest.spyOn(SalesDocModel, 'writeDocumentIn').mockResolvedValue({ order_uuid: ORDER, order_number: 'SO-1' });
    const close = jest.spyOn(SalesDocModel, 'closeQuotationIn').mockResolvedValue();
    await SalesOrderModel.fromQuotation(S, 'q-uuid', USER_A);
    expect(open).toHaveBeenCalledWith(client, S, 'q-uuid');
    expect(write).toHaveBeenCalledWith(client, S, expect.objectContaining({
      saleType: 'sales_order', prefix: 'SO', sourceOrderUuid: 'q-uuid',
      data: expect.objectContaining({ customer_uuid: CUST, discount_amount: 5, items: expect.any(Array) }),
    }));
    expect(close).toHaveBeenCalled();
    expect(client.sqls()).toEqual(['BEGIN', 'COMMIT']);
  });

  it('lists orders with their delivery state', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({
      rows: [{ order_uuid: ORDER, status: 'pending', ordered_quantity: '10', delivered_quantity: '4', total_amount: '100' }],
    });
    const rows = await SalesOrderModel.list(S);
    expect(rows[0]).toMatchObject({ state: 'partial', ordered_quantity: 10, delivered_quantity: 4 });
    expect(spy.mock.calls[0][0]).toContain("o.sale_type = 'sales_order'");
    expect(spy.mock.calls[0][1].slice(0, 2)).toEqual([TENANT_A, BIZ]);
  });
});

describe('routes', () => {
  const app = createApp();
  const token = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(S);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'byabshayi', features: ['sales'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  });

  it.each([
    ['get', '/api/v1/sales/orders', 'list', [], 200],
    ['post', '/api/v1/sales/orders', 'create', {}, 201],
    ['get', `/api/v1/sales/orders/${ORDER}`, 'get', {}, 200],
    ['post', `/api/v1/sales/orders/${ORDER}/deliveries`, 'deliver', {}, 201],
    ['post', `/api/v1/sales/orders/${ORDER}/cancel`, 'cancel', {}, 200],
    ['post', `/api/v1/sales/quotations/${ORDER}/to-order`, 'fromQuotation', {}, 201],
  ])('%s %s', async (method, url, fn, answer, status) => {
    const spy = jest.spyOn(SalesOrderModel, fn).mockResolvedValue(answer);
    const res = await request(app)[method](url).set(token).send({});
    expect(res.status).toBe(status);
    expect(spy).toHaveBeenCalled();
  });
});

/**
 * Due dates on credit sales and purchase orders (mocked DB).
 * Design: business-frontend/docs/superpowers/specs/2026-11-26-due-dates-payment-terms-design.md
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const SaleModel = require('../src/models/SaleModel');
const PurchasingModel = require('../src/models/PurchasingModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const { addDays } = require('../src/billing/billingRules');
const { todayInDhaka } = require('../src/warranty/warrantyRules');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const B = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
const S = { tenantUuid: T, businessUuid: B };
const C = '99999999-9999-4999-8999-999999999999';
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SUP = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const PO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const ITEMS = [{ productId: P1, quantity: 2, unitPrice: 50 }];

beforeEach(() => { pool.connect.mockReset(); pool.query.mockReset(); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

// ── Sales ────────────────────────────────────────────────────────────────────
describe('SaleModel.createOrder: due date', () => {
  function saleDb({ term = null } = {}) {
    const client = fakeClient([
      [/^SELECT 1 FROM sales\.tenant_customers .* FOR UPDATE/, [{}]],
      [/AS due\b/, [{ due: '0', credit_limit: '0', payment_terms_days: term }]],
      [/FROM catalog\.products WHERE tenant_uuid = \$1 AND business_uuid = \$3 AND product_uuid = ANY\(\$2\)/,
        (p) => p[1].map((id) => ({ product_uuid: id, has_warranty: false, warranty_period: null, warranty_type: null, requires_serial: false }))],
      [/^SELECT warehouse_uuid FROM inventory\.warehouses/, [{ warehouse_uuid: W }]],
      [/^INSERT INTO sales\.orders/, [{ order_uuid: 'o-1', order_number: 'POS-1', total_amount: '100' }]],
      [/^SELECT t\.plan_code/, []],
    ]);
    pool.connect.mockResolvedValue(client);
    return client;
  }
  const sell = (extra = {}) => SaleModel.createOrder({
    tenantUuid: T, businessUuid: B, userId: USER_A, items: ITEMS, paymentMethod: 'halkhata', customerId: C, ...extra,
  });
  const dueOf = (client) => {
    const insert = client.find(/^INSERT INTO sales\.orders/)[0];
    expect(insert.sql).toMatch(/customer_uuid, due_date/);
    return insert.params[19];
  };
  const today = todayInDhaka();

  it("counts the customer's term from the sale day", async () => {
    const client = saleDb({ term: 15 });
    await sell();
    expect(dueOf(client)).toBe(addDays(today, 15));
    expect(client.find(/AS due\b/)[0].sql).toMatch(/tc\.payment_terms_days/);
  });

  it('keeps the date the counter gave', async () => {
    const client = saleDb({ term: 15 });
    await sell({ dueDate: addDays(today, 3) });
    expect(dueOf(client)).toBe(addDays(today, 3));
  });

  it('has no due date without a term or a date', async () => {
    const client = saleDb();
    await sell();
    expect(dueOf(client)).toBeNull();
  });

  it('refuses a due date before the sale and stores nothing', async () => {
    const client = saleDb({ term: 15 });
    await expect(sell({ dueDate: addDays(today, -1) })).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT INTO sales\.orders/)).toHaveLength(0);
    expect(client.sqls()).toContain('ROLLBACK');
  });

  it('ignores a due date on a cash sale, even a wrong one', async () => {
    const client = saleDb({ term: 15 });
    await sell({ paymentMethod: 'cash', dueDate: addDays(today, -1) });
    expect(dueOf(client)).toBeNull();
  });
});

// ── Purchase orders ──────────────────────────────────────────────────────────
describe('PurchasingModel.createPurchaseOrder: due date', () => {
  function poDb({ term = null } = {}) {
    const client = fakeClient([
      [/^SELECT payment_terms_days FROM purchasing\.suppliers/, [{ payment_terms_days: term }]],
      [/^SELECT business_uuid FROM inventory\.warehouses/, [{ business_uuid: B }]],
      [/^SELECT product_uuid FROM catalog\.products/, [{ product_uuid: P1 }]],
      [/^SELECT COUNT\(\*\) AS cnt/, [{ cnt: '0' }]],
      [/^INSERT INTO purchasing\.purchase_orders/, [{ po_uuid: PO }]],
      [/^SELECT payment_method_uuid FROM finance\.payment_methods/, [{ payment_method_uuid: 'pm-1' }]],
      [/^INSERT INTO finance\.payments/, [{ payment_uuid: 'pay-1' }]],
    ]);
    pool.connect.mockResolvedValue(client);
    return client;
  }
  const create = (data) => PurchasingModel.createPurchaseOrder(
    S, { supplier_uuid: SUP, warehouse_uuid: W, items: [{ product_uuid: P1, quantity: 1, unit_cost: 100 }], ...data }, USER_A,
  );
  const dates = (client) => {
    const insert = client.find(/^INSERT INTO purchasing\.purchase_orders/)[0];
    expect(insert.sql).toMatch(/business_uuid, due_date/);
    return { purchase: insert.params[4], due: insert.params[19] };
  };

  it("counts the supplier's term from the purchase date", async () => {
    const client = poDb({ term: 30 });
    await create({ purchase_date: '2026-11-01' });
    expect(dates(client)).toEqual({ purchase: '2026-11-01', due: '2026-12-01' });
  });

  it('keeps the date given, and has none without a term or a date', async () => {
    const given = poDb({ term: 30 });
    await create({ purchase_date: '2026-11-01', due_date: '2026-11-05' });
    expect(dates(given).due).toBe('2026-11-05');
    const none = poDb();
    await create({ purchase_date: '2026-11-01' });
    expect(dates(none).due).toBeNull();
  });

  it('refuses a due date before the purchase and writes nothing', async () => {
    const client = poDb({ term: 30 });
    await expect(create({ purchase_date: '2026-11-01', due_date: '2026-10-31' }))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/due_date/) });
    expect(client.find(/^INSERT/)).toHaveLength(0);
  });

  it('dates an order without a date by the Dhaka calendar', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
    jest.setSystemTime(new Date('2026-11-25T20:00:00Z'));
    const client = poDb({ term: 1 });
    await create({});
    expect(dates(client)).toEqual({ purchase: '2026-11-26', due: '2026-11-27' });
  });

  it('dates an up-front payment like the order', async () => {
    const client = poDb();
    await create({ purchase_date: '2026-11-01', paid_amount: 10 });
    expect(client.find(/^INSERT INTO finance\.payments/)[0].params).toContain('2026-11-01');
  });

  it('refuses a purchase date that is not a real date', async () => {
    poDb();
    await expect(create({ purchase_date: '2026-02-30' })).rejects.toMatchObject({ statusCode: 400 });
    expect(pool.connect).not.toHaveBeenCalled();
  });
});

// ── Reads and routes ─────────────────────────────────────────────────────────
describe('reads return dates as text', () => {
  const sqlsOf = () => pool.query.mock.calls.map((c) => String(c[0]));

  it('purchase order list and detail', async () => {
    pool.query.mockResolvedValue({ rows: [{ po_uuid: PO }] });
    await PurchasingModel.listPurchaseOrders(S);
    await PurchasingModel.getPurchaseOrder(S, PO);
    const [list, detail] = sqlsOf();
    for (const sql of [list, detail]) {
      expect(sql).toMatch(/po\.due_date::text AS due_date/);
      expect(sql).toMatch(/po\.purchase_date::text AS purchase_date/);
    }
  });

  it('sales order list and detail', async () => {
    pool.query.mockResolvedValue({ rows: [{ order_uuid: PO }] });
    await SaleModel.listOrders(S);
    await SaleModel.getOrderByUuid(S, PO);
    const sqls = sqlsOf();
    expect(sqls[0]).toMatch(/o\.due_date::text AS due_date/);
    expect(sqls[1]).toMatch(/o\.due_date::text AS due_date/);
  });
});

describe('POS routes pass the due date on', () => {
  const sale = (extra) => ({ items: ITEMS, payment_method: 'halkhata', customer_uuid: C, ...extra });
  let app;
  beforeEach(() => {
    app = createApp();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(T);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(B);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(SaleModel, 'createOrder').mockResolvedValue({ order_uuid: 'o-1' });
  });
  const owner = () => bearer(USER_A, 'grameen_business_tenant');

  it('on a single sale', async () => {
    await request(app).post('/api/v1/sales/pos').set(owner()).send(sale({ due_date: '2026-12-01' }));
    expect(SaleModel.createOrder).toHaveBeenCalledWith(expect.objectContaining({ dueDate: '2026-12-01' }));
  });

  it('on every sale of an offline batch', async () => {
    await request(app).post('/api/v1/pos/sync/offline-sales').set(owner())
      .send({ sales: [sale({ dueDate: '2026-12-02' }), sale({})] });
    expect(SaleModel.createOrder.mock.calls.map((c) => c[0].dueDate)).toEqual(['2026-12-02', null]);
  });
});

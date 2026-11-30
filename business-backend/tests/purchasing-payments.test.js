/**
 * Supplier payments (S3): paying against a purchase order records a finance payment, moves the
 * order's paid amount and status in one locked transaction, and never pays more than is owed.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const PurchasingModel = require('../src/models/PurchasingModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');
const BusinessScope = require('../src/utils/businessScope');

const T = TENANT_A;
const U = USER_A;
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S = { tenantUuid: TENANT_A, businessUuid: B };
const SCOPE = S;
const SUP = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const PO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const PM = '77777777-0000-4000-8000-000000000001';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';

const PO_ROW = { po_uuid: PO, po_number: 'PO-202611-0001', supplier_uuid: SUP, warehouse_uuid: W, status: 'approved', total_amount: '1000.00', paid_amount: '300.00' };

function db({ po = PO_ROW, returned = '0' } = {}) {
  const client = fakeClient([
    [/^SELECT \* FROM purchasing\.purchase_orders .* FOR UPDATE/, po ? [po] : []],
    [/FROM purchasing\.purchase_returns .* AS returned, .*purchasing\.debit_notes/, [{ returned, debited: '0' }]],
    [/^INSERT INTO finance\.payment_methods/, []],
    [/^SELECT payment_method_uuid FROM finance\.payment_methods/, [{ payment_method_uuid: PM }]],
    [/^SELECT COUNT\(\*\) AS cnt FROM finance\.payments/, [{ cnt: '4' }]],
    [/^INSERT INTO finance\.payments/, (p) => [{ payment_uuid: 'pay-1', payment_number: p[1], amount: p[5] }]],
    [/^SELECT COALESCE\(SUM\(received_quantity\)/, [{ received: '0' }]],
    [/^UPDATE purchasing\.purchase_orders SET paid_amount/, (p) => [{ ...(po || {}), paid_amount: p[2], payment_status: p[3] }]],
    [/^SELECT payment_terms_days FROM purchasing\.suppliers/, [{}]],
    [/^SELECT business_uuid FROM inventory\.warehouses/, [{ business_uuid: B }]],
    [/^SELECT product_uuid FROM catalog\.products/, (p) => p[1].map((id) => ({ product_uuid: id }))],
    [/^SELECT COUNT\(\*\) AS cnt FROM purchasing\.purchase_orders/, [{ cnt: '0' }]],
    [/^INSERT INTO purchasing\.purchase_orders/, (p) => [{ po_uuid: PO, supplier_uuid: SUP, total_amount: p[13], paid_amount: p[14] }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}
beforeEach(() => pool.connect.mockReset());

describe('PurchasingModel.payPurchaseOrder', () => {
  const pay = (data) => PurchasingModel.payPurchaseOrder(S, PO, data, U);

  it('records a finance payment linked to the order and supplier', async () => {
    const client = db();
    await pay({ amount: 200, method: 'cash', transaction_id: 'TX1', notes: 'প্রথম কিস্তি' });
    const insert = client.find(/^INSERT INTO finance\.payments/)[0];
    expect(insert.sql).toMatch(/'paid','purchase_order'/);
    // [tenant, number, order, supplier, date, amount, payment method, transaction id, notes, user]
    expect(insert.params[0]).toBe(T);
    expect(insert.params[2]).toBe(PO);
    expect(insert.params[3]).toBe(SUP);
    expect(insert.params[5]).toBe(200);
    expect(insert.params[6]).toBe(PM);
    expect(insert.params[7]).toBe('TX1');
    expect(insert.params[9]).toBe(U);
  });

  it('locks the supplier before reading what is owed, so a debit note cannot slip in between', async () => {
    const client = db();
    await pay({ amount: 200, method: 'cash' });
    const sqls = client.sqls();
    const lock = sqls.findIndex((s) => /^SELECT supplier_uuid FROM purchasing\.suppliers .* FOR UPDATE$/.test(s));
    const order = sqls.findIndex((s) => /^SELECT \* FROM purchasing\.purchase_orders .* FOR UPDATE/.test(s));
    const read = sqls.findIndex((s) => /FROM purchasing\.debit_notes/.test(s));
    expect(order).toBeGreaterThanOrEqual(0);
    expect(lock).toBeGreaterThan(order);
    expect(read).toBeGreaterThan(lock);
    expect(client.log[lock].params).toEqual([T, B, SUP]);
  });

  it('moves the order paid amount and payment status', async () => {
    const client = db();
    const out = await pay({ amount: 200, method: 'cash' });
    const update = client.find(/^UPDATE purchasing\.purchase_orders SET paid_amount/)[0];
    expect(update.params.slice(0, 4)).toEqual([T, PO, 500, 'partial']);
    expect(out).toMatchObject({ payment: { amount: 200 }, order: { paid_amount: 500, payment_status: 'partial' } });
  });

  it('marks the order paid when the last of it is settled', async () => {
    const client = db();
    await pay({ amount: 700, method: 'bank_transfer' });
    expect(client.find(/^UPDATE purchasing\.purchase_orders SET paid_amount/)[0].params[3]).toBe('paid');
  });

  it('GUARD: refuses more than is still owed, with no payment row', async () => {
    const client = db();
    await expect(pay({ amount: 701, method: 'cash' })).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT INTO finance\.payments/)).toHaveLength(0);
    expect(client.sqls()).toContain('ROLLBACK');
  });

  it('GUARD: goods already sent back count as settled', async () => {
    db({ returned: '400' });
    await expect(pay({ amount: 400, method: 'cash' })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: refuses a cancelled order, an unknown method and a missing order', async () => {
    db({ po: { ...PO_ROW, status: 'cancelled' } });
    await expect(pay({ amount: 10, method: 'cash' })).rejects.toMatchObject({ statusCode: 400 });
    db();
    await expect(pay({ amount: 10, method: 'bitcoin' })).rejects.toMatchObject({ statusCode: 400 });
    db({ po: null });
    await expect(pay({ amount: 10, method: 'cash' })).rejects.toMatchObject({ statusCode: 404 });
  });

  it('creates the tenant payment method on first use (payments need one), without duplicating it', async () => {
    const client = db();
    await pay({ amount: 10, method: 'mobile_banking' });
    const create = client.find(/^INSERT INTO finance\.payment_methods/)[0];
    expect(create.sql).toMatch(/ON CONFLICT \(tenant_uuid, business_uuid, name\) DO NOTHING/);
    expect(create.params).toEqual([T, B, 'মোবাইল ব্যাংকিং', 'mobile_banking']);
  });

  it('numbers the payment inside the transaction under a lock', async () => {
    const client = db();
    await pay({ amount: 10, method: 'cash' });
    const sqls = client.sqls();
    const lock = sqls.findIndex((s) => /pg_advisory_xact_lock/.test(s));
    const insert = sqls.findIndex((s) => /^INSERT INTO finance\.payments/.test(s));
    expect(lock).toBeGreaterThan(0);
    expect(lock).toBeLessThan(insert);
    expect(client.find(/^INSERT INTO finance\.payments/)[0].params[1]).toMatch(/^PAY-\d{6}-0005$/);
  });

  it('runs in one transaction and rolls back when a step fails', async () => {
    const client = db();
    client.query = ((orig) => async (sql, p) => {
      if (/^UPDATE purchasing\.purchase_orders SET paid_amount/.test(String(sql).replace(/\s+/g, ' ').trim())) throw new Error('boom');
      return orig(sql, p);
    })(client.query.bind(client));
    await expect(pay({ amount: 10, method: 'cash' })).rejects.toThrow('boom');
    expect(client.sqls()).toContain('ROLLBACK');
    expect(client.sqls()).not.toContain('COMMIT');
  });
});

describe('PurchasingModel.createPurchaseOrder with an up-front payment', () => {
  const create = (data) => PurchasingModel.createPurchaseOrder(S, { supplier_uuid: SUP, warehouse_uuid: W, items: [{ product_uuid: P1, quantity: 10, unit_cost: 100 }], ...data }, U);

  it('records the money as a real payment, so paid amounts always trace to a payment', async () => {
    const client = db();
    await create({ paid_amount: 200, payment_method: 'cash' });
    const insert = client.find(/^INSERT INTO finance\.payments/)[0];
    expect(insert.params[2]).toBe(PO);
    expect(insert.params[5]).toBe(200);
  });

  it('records no payment when nothing was paid', async () => {
    const client = db();
    await create({});
    expect(client.find(/^INSERT INTO finance\.payments/)).toHaveLength(0);
  });
});

describe('PurchasingModel.updatePurchaseOrderStatus with payments', () => {
  it('GUARD: refuses to cancel an order that has been paid on', async () => {
    // no goods received, but money was paid
    db({ po: { ...PO_ROW, status: 'approved', paid_amount: '300.00' } });
    await expect(PurchasingModel.updatePurchaseOrderStatus(S, PO, 'cancelled')).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('what we still owe is shown on the order', () => {
  afterEach(() => pool.query.mockReset());

  it('the list and the detail carry payable (total - paid - goods returned, never below zero)', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await PurchasingModel.listPurchaseOrders(S, {});
    expect(String(pool.query.mock.calls[0][0])).toMatch(/AS payable/);
    pool.query.mockReset();
    pool.query
      .mockResolvedValueOnce({ rows: [{ po_uuid: PO, payable: '500.00' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    await PurchasingModel.getPurchaseOrder(S, PO);
    expect(String(pool.query.mock.calls[0][0])).toMatch(/AS payable/);
  });
});

describe('PurchasingModel.listOrderPayments', () => {
  afterEach(() => pool.query.mockReset());

  it('lists the payments made on one order, scoped to the tenant', async () => {
    pool.query.mockResolvedValue({ rows: [{ payment_uuid: 'pay-1', amount: '200.00' }], rowCount: 1 });
    const rows = await PurchasingModel.listOrderPayments(S, PO);
    const [sql, params] = pool.query.mock.calls[0];
    expect(String(sql)).toMatch(/p\.tenant_uuid = \$1/);
    expect(String(sql)).toMatch(/reference_type = 'purchase_order'/);
    expect(params).toEqual([T, B, PO]);
    expect(rows).toEqual([{ payment_uuid: 'pay-1', amount: '200.00' }]);
  });
});

describe('API: /api/v1/purchasing/purchase-orders/:po/payments', () => {
  let app;
  beforeEach(() => {
    app = createApp();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(B);
    jest.spyOn(PurchasingModel, 'payPurchaseOrder').mockResolvedValue({ payment: { payment_uuid: 'pay-1' }, order: { po_uuid: PO } });
    jest.spyOn(PurchasingModel, 'listOrderPayments').mockResolvedValue([{ payment_uuid: 'pay-1' }]);
  });
  afterEach(() => jest.restoreAllMocks());
  const owner = () => bearer(USER_A, 'grameen_business_tenant');

  it('POST records the payment as the signed-in user', async () => {
    const res = await request(app).post(`/api/v1/purchasing/purchase-orders/${PO}/payments`).set(owner()).send({ amount: 200, method: 'cash' });
    expect(res.status).toBe(201);
    expect(PurchasingModel.payPurchaseOrder).toHaveBeenCalledWith(SCOPE, PO, expect.objectContaining({ amount: 200, method: 'cash' }), USER_A);
  });

  it('GET lists the payments of the order', async () => {
    const res = await request(app).get(`/api/v1/purchasing/purchase-orders/${PO}/payments`).set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([{ payment_uuid: 'pay-1' }]);
    expect(PurchasingModel.listOrderPayments).toHaveBeenCalledWith(SCOPE, PO);
  });

  it('shows the model refusal message (400), not a generic error', async () => {
    PurchasingModel.payPurchaseOrder.mockRejectedValue(Object.assign(new Error('পরিশোধ বাকির চেয়ে বেশি (owed)'), { statusCode: 400 }));
    const res = await request(app).post(`/api/v1/purchasing/purchase-orders/${PO}/payments`).set(owner()).send({ amount: 9999, method: 'cash' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/owed/);
  });
});

describe('PurchasingModel: payments are booked', () => {
  const Bookkeeper = require('../src/finance/bookkeeper');
  let spy;
  beforeEach(() => { spy = jest.spyOn(Bookkeeper, 'recordSupplierPayment').mockImplementation(async (c) => { c.log.push({ sql: 'BOOKED' }); return { entry_number: 'JE-1' }; }); });
  afterEach(() => spy.mockRestore());

  it('a supplier payment is booked inside the transaction with its number, amount, method and date', async () => {
    const client = db();
    await PurchasingModel.payPurchaseOrder(S, PO, { amount: 200, method: 'mobile_banking', payment_date: '2026-11-20' }, U);
    expect(spy).toHaveBeenCalledTimes(1);
    const [c, tenant, args] = spy.mock.calls[0];
    expect(c).toBe(client);
    expect(tenant).toEqual(S);
    expect(args).toMatchObject({ number: expect.stringMatching(/^PAY-\d{6}-0005$/), amount: 200, method: 'mobile_banking', date: '2026-11-20', userId: U });
    const sqls = client.sqls();
    expect(sqls.indexOf('BOOKED')).toBeLessThan(sqls.indexOf('COMMIT'));
  });

  it('an up-front payment made when the order is created is booked too', async () => {
    db();
    await PurchasingModel.createPurchaseOrder(S, { supplier_uuid: SUP, warehouse_uuid: W, items: [{ product_uuid: P1, quantity: 10, unit_cost: 100 }], paid_amount: 200, payment_method: 'cash' }, U);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][2]).toMatchObject({ amount: 200, method: 'cash' });
  });

  it('rolls the payment back when the books cannot be written', async () => {
    spy.mockRejectedValue(new Error('books'));
    const client = db();
    await expect(PurchasingModel.payPurchaseOrder(S, PO, { amount: 10, method: 'cash' }, U)).rejects.toThrow('books');
    expect(client.sqls()).toContain('ROLLBACK');
    expect(client.sqls()).not.toContain('COMMIT');
  });
});

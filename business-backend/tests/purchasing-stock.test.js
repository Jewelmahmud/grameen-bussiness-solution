/**
 * Purchase-to-stock (S3): receiving goods and returning them to a supplier move stock
 * only through the stock ledger and real columns; the guards keep the numbers honest.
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
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S = { tenantUuid: TENANT_A, businessUuid: B };
const SCOPE = S;
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SUP = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const PO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const RET = '99999999-0000-4000-8000-000000000009';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const P2 = 'cccccccc-cccc-4ccc-8ccc-000000000002';
const OTHER = 'cccccccc-cccc-4ccc-8ccc-000000000003';
const U = USER_A;

const PO_ROW = { po_uuid: PO, po_number: 'PO-202611-0001', warehouse_uuid: W, supplier_uuid: SUP, status: 'pending' };
const item = (product, ordered, received, cost = '100.00') => ({ id: 1, product_uuid: product, variant_uuid: null, quantity: String(ordered), received_quantity: String(received), unit_cost: cost });

/** A fake database for one purchase order. */
function db({
  po = PO_ROW,
  poItems = [item(P1, 10, 0)],
  after = [{ quantity: '10', received_quantity: '10' }],
  returned = [],
  receivedSum = '0',
  supplierOk = true,
  warehouseOk = true,
  knownProducts = [P1, P2],
} = {}) {
  const client = fakeClient([
    [/^SELECT \* FROM purchasing\.purchase_orders .* FOR UPDATE/, po ? [po] : []],
    [/^SELECT business_uuid FROM inventory\.warehouses/, warehouseOk ? [{ business_uuid: B }] : []],
    [/^SELECT id, quantity, received_quantity FROM purchasing\.purchase_order_items/, (params) => poItems.filter((i) => i.product_uuid === params[1])],
    [/^UPDATE purchasing\.purchase_order_items SET received_quantity/, [{}]],
    [/^SELECT quantity, received_quantity FROM purchasing\.purchase_order_items/, after],
    [/^SELECT product_uuid, variant_uuid, quantity, received_quantity, unit_cost FROM purchasing\.purchase_order_items/, poItems],
    [/^SELECT pri\.product_uuid/, returned],
    [/^SELECT COALESCE\(SUM\(received_quantity\)/, [{ received: receivedSum }]],
    [/^UPDATE purchasing\.purchase_orders SET status/, (params) => [{ ...(po || {}), status: params[2] }]],
    [/^UPDATE inventory\.stock/, [{ quantity: '25' }]],
    [/^SELECT payment_terms_days FROM purchasing\.suppliers/, supplierOk ? [{}] : []],
    [/^SELECT product_uuid FROM catalog\.products/, (params) => knownProducts.filter((p) => params[1].includes(p)).map((p) => ({ product_uuid: p }))],
    [/^SELECT COUNT\(\*\) AS cnt FROM purchasing\.purchase_orders/, [{ cnt: '0' }]],
    [/^SELECT COUNT\(\*\) AS cnt FROM purchasing\.purchase_returns/, [{ cnt: '0' }]],
    [/^SELECT COUNT\(\*\) AS cnt FROM purchasing\.goods_receipts/, [{ cnt: '0' }]],
    [/^INSERT INTO purchasing\.purchase_orders/, (params) => [{ po_uuid: PO, total_amount: params[13], params }]],
    [/^INSERT INTO purchasing\.purchase_returns/, [{ return_uuid: RET, po_uuid: PO }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}
beforeEach(() => pool.connect.mockReset());

describe('PurchasingModel.receiveGoods', () => {
  const receive = (items) => PurchasingModel.receiveGoods(S, PO, items, U);

  it('adds stock through the ledger: a positive "purchase" movement referencing the PO', async () => {
    const client = db();
    await receive([{ product_uuid: P1, received_quantity: 4 }]);
    const moves = client.find(/^INSERT INTO inventory\.stock_movements/);
    expect(moves).toHaveLength(1);
    expect(moves[0].params.slice(0, 8)).toEqual([T, P1, W, 'purchase', 4, 25, 'purchase_order', PO]);
    expect(moves[0].params[9]).toBe(U);
  });

  it('creates a missing stock row with the warehouse business (business_uuid is required)', async () => {
    const client = db();
    await receive([{ product_uuid: P1, received_quantity: 4 }]);
    expect(client.find(/^INSERT INTO inventory\.stock \(/)[0].params).toEqual([T, B, P1, null, W]);
  });

  it('never touches the quantity_on_hand column (it does not exist)', async () => {
    const client = db();
    await receive([{ product_uuid: P1, received_quantity: 4 }]);
    expect(client.sqls().join('\n')).not.toMatch(/quantity_on_hand/);
  });

  it('is partial until everything ordered has arrived, then received', async () => {
    db({ after: [{ quantity: '10', received_quantity: '4' }] });
    expect((await receive([{ product_uuid: P1, received_quantity: 4 }])).new_status).toBe('partial');
    const client = db({ after: [{ quantity: '10', received_quantity: '10' }] });
    expect((await receive([{ product_uuid: P1, received_quantity: 10 }])).new_status).toBe('received');
    expect(client.find(/^UPDATE purchasing\.purchase_orders SET status/)[0].params[2]).toBe('received');
  });

  it('GUARD: refuses more than what is still to come, and moves no stock', async () => {
    const client = db({ poItems: [item(P1, 10, 8)] });
    await expect(receive([{ product_uuid: P1, received_quantity: 3 }])).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT INTO inventory\.stock_movements/)).toHaveLength(0);
    expect(client.sqls()).toContain('ROLLBACK');
  });

  it('GUARD: allows exactly what is still to come', async () => {
    const client = db({ poItems: [item(P1, 10, 8)] });
    await receive([{ product_uuid: P1, received_quantity: 2 }]);
    expect(client.find(/^INSERT INTO inventory\.stock_movements/)).toHaveLength(1);
  });

  it('GUARD: refuses an item that is not on the order (instead of silently skipping it)', async () => {
    const client = db();
    await expect(receive([{ product_uuid: OTHER, received_quantity: 4 }])).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT INTO inventory\.stock_movements/)).toHaveLength(0);
  });

  it('refuses a cancelled or already fully received order', async () => {
    db({ po: { ...PO_ROW, status: 'cancelled' } });
    await expect(receive([{ product_uuid: P1, received_quantity: 4 }])).rejects.toMatchObject({ statusCode: 400 });
    db({ po: { ...PO_ROW, status: 'received' } });
    await expect(receive([{ product_uuid: P1, received_quantity: 4 }])).rejects.toMatchObject({ statusCode: 400 });
  });

  it("answers 404 for a PO that is not this tenant's", async () => {
    db({ po: null });
    await expect(receive([{ product_uuid: P1, received_quantity: 4 }])).rejects.toMatchObject({ statusCode: 404 });
  });

  it('rolls everything back when the stock change fails', async () => {
    const client = db();
    client.query = ((orig) => async (sql, p) => {
      if (/^UPDATE inventory\.stock/.test(String(sql).replace(/\s+/g, ' ').trim())) throw new Error('disk full');
      return orig(sql, p);
    })(client.query.bind(client));
    await expect(receive([{ product_uuid: P1, received_quantity: 4 }])).rejects.toThrow('disk full');
    expect(client.sqls()).toContain('ROLLBACK');
    expect(client.sqls()).not.toContain('COMMIT');
  });
});

describe('PurchasingModel.updatePurchaseOrderStatus', () => {
  const set = (status) => PurchasingModel.updatePurchaseOrderStatus(S, PO, status);

  it('approves a pending order', async () => {
    const client = db();
    expect((await set('approved')).status).toBe('approved');
    expect(client.find(/^UPDATE purchasing\.purchase_orders SET status/)[0].params[2]).toBe('approved');
  });

  it('GUARD: cannot be set to received or partial by hand (stock would not match)', async () => {
    const client = db();
    await expect(set('received')).rejects.toMatchObject({ statusCode: 400 });
    await expect(set('partial')).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^UPDATE purchasing\.purchase_orders SET status/)).toHaveLength(0);
  });

  it('GUARD: cannot cancel an order that already received goods', async () => {
    db({ po: { ...PO_ROW, status: 'partial' }, receivedSum: '4' });
    await expect(set('cancelled')).rejects.toMatchObject({ statusCode: 400 });
  });

  it('cancels an order nothing has arrived for', async () => {
    db({ po: { ...PO_ROW, status: 'approved' }, receivedSum: '0' });
    expect((await set('cancelled')).status).toBe('cancelled');
  });

  it('answers 404 for an unknown order and 400 for an unknown status', async () => {
    db({ po: null });
    await expect(set('approved')).rejects.toMatchObject({ statusCode: 404 });
    db();
    await expect(set('nonsense')).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('PurchasingModel.createPurchaseOrder', () => {
  const create = (data) => PurchasingModel.createPurchaseOrder(S, { supplier_uuid: SUP, warehouse_uuid: W, items: [{ product_uuid: P1, quantity: 10, unit_cost: 100 }], ...data }, U);

  it('stores the total the server worked out, not the one the client sent', async () => {
    const client = db();
    await create({ subtotal: 1, total_amount: 1, tax_amount: 500 });
    const insert = client.find(/^INSERT INTO purchasing\.purchase_orders/)[0];
    expect(insert.params[6]).toBe(1000); // subtotal
    expect(insert.params[13]).toBe(1000); // total
  });

  it('GUARD: refuses a supplier that is not this tenant\'s', async () => {
    const client = db({ supplierOk: false });
    await expect(create()).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT INTO purchasing\.purchase_orders/)).toHaveLength(0);
  });

  it('GUARD: refuses a warehouse that is not this tenant\'s', async () => {
    db({ warehouseOk: false });
    await expect(create()).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: refuses a product that is not this tenant\'s', async () => {
    db({ knownProducts: [] });
    await expect(create()).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: refuses payment above the total', async () => {
    db();
    await expect(create({ paid_amount: 1001 })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('numbers the order inside the transaction, under a per-tenant lock (no two orders get one number)', async () => {
    const client = db();
    await create();
    const sqls = client.sqls();
    const lock = sqls.findIndex((s) => /pg_advisory_xact_lock/.test(s));
    const count = sqls.findIndex((s) => /SELECT COUNT\(\*\) AS cnt FROM purchasing\.purchase_orders/.test(s));
    const insert = sqls.findIndex((s) => /^INSERT INTO purchasing\.purchase_orders/.test(s));
    expect(lock).toBeGreaterThan(0);
    expect(lock).toBeLessThan(count);
    expect(count).toBeLessThan(insert);
  });
});

describe('PurchasingModel.createPurchaseReturn', () => {
  const ret = (items) => PurchasingModel.createPurchaseReturn(S, { po_uuid: PO, items }, U);
  const received = [item(P1, 10, 6)];

  it('takes stock out through the ledger: a negative "purchase_return" movement referencing the return', async () => {
    const client = db({ poItems: received });
    await ret([{ product_uuid: P1, quantity: 2 }]);
    const moves = client.find(/^INSERT INTO inventory\.stock_movements/);
    expect(moves).toHaveLength(1);
    expect(moves[0].params.slice(0, 8)).toEqual([T, P1, W, 'purchase_return', -2, 25, 'purchase_return', RET]);
  });

  it('no longer hides a shortfall with GREATEST(0, ...) or the missing quantity_on_hand column', async () => {
    const client = db({ poItems: received });
    await ret([{ product_uuid: P1, quantity: 2 }]);
    expect(client.sqls().join('\n')).not.toMatch(/quantity_on_hand|GREATEST/);
  });

  it('GUARD: refuses more than was received minus what was already returned', async () => {
    const client = db({ poItems: received, returned: [{ product_uuid: P1, variant_uuid: null, returned: '5' }] });
    await expect(ret([{ product_uuid: P1, quantity: 2 }])).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT INTO inventory\.stock_movements/)).toHaveLength(0);
  });

  it('GUARD: refuses a product that is not on the order', async () => {
    db({ poItems: received });
    await expect(ret([{ product_uuid: OTHER, quantity: 1 }])).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: values the return at the order cost, not the cost the client sent', async () => {
    const client = db({ poItems: received });
    await ret([{ product_uuid: P1, quantity: 2, unit_cost: 1 }]);
    const header = client.find(/^INSERT INTO purchasing\.purchase_returns/)[0];
    expect(header.params).toContain(200); // subtotal
  });

  it('numbers the return inside the transaction under a lock', async () => {
    const client = db({ poItems: received });
    await ret([{ product_uuid: P1, quantity: 1 }]);
    const sqls = client.sqls();
    expect(sqls.findIndex((s) => /pg_advisory_xact_lock/.test(s))).toBeGreaterThan(0);
  });
});

describe('PurchasingModel.getPurchaseOrder', () => {
  afterEach(() => pool.query.mockReset());

  it('tells each item how much of it was already returned to the supplier (so a return can be limited)', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ po_uuid: PO }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ product_uuid: P1, returned_quantity: '2.000' }], rowCount: 1 });
    const po = await PurchasingModel.getPurchaseOrder(S, PO);
    const itemsSql = pool.query.mock.calls.map((c) => String(c[0])).find((s) => /purchase_order_items/.test(s));
    expect(itemsSql).toMatch(/AS returned_quantity/);
    expect(itemsSql).toMatch(/purchase_return_items/);
    expect(po.items[0].returned_quantity).toBe('2.000');
  });
});

describe('PurchasingModel: bookkeeping', () => {
  const Bookkeeper = require('../src/finance/bookkeeper');
  let spies;
  beforeEach(() => {
    spies = {
      receipt: jest.spyOn(Bookkeeper, 'recordPurchaseReceipt').mockImplementation(async (c) => { c.log.push({ sql: 'BOOKED' }); return { entry_number: 'JE-1' }; }),
      ret: jest.spyOn(Bookkeeper, 'recordPurchaseReturn').mockImplementation(async (c) => { c.log.push({ sql: 'BOOKED' }); return { entry_number: 'JE-1' }; }),
    };
  });
  afterEach(() => Object.values(spies).forEach((s) => s.mockRestore()));

  it('books goods received inside the transaction, with exactly what arrived', async () => {
    const client = db({ poItems: [item(P1, 10, 0), { ...item(P2, 5, 0), id: 2 }] });
    await PurchasingModel.receiveGoods(S, PO, [{ product_uuid: P1, received_quantity: 4 }, { product_uuid: P2, received_quantity: 0 }], U);
    expect(spies.receipt).toHaveBeenCalledTimes(1);
    const [c, tenant, args] = spies.receipt.mock.calls[0];
    expect(c).toBe(client);
    expect(tenant).toEqual(S);
    expect(args.po).toMatchObject({ po_uuid: PO, po_number: 'PO-202611-0001' });
    expect(args.received).toEqual([{ product_uuid: P1, variant_uuid: null, quantity: 4 }]);
    expect(args.userId).toBe(U);
    const sqls = client.sqls();
    expect(sqls.indexOf('BOOKED')).toBeLessThan(sqls.indexOf('COMMIT'));
  });

  it('rolls the receipt (stock and all) back when the books cannot be written', async () => {
    spies.receipt.mockRejectedValue(new Error('books'));
    const client = db();
    await expect(PurchasingModel.receiveGoods(S, PO, [{ product_uuid: P1, received_quantity: 4 }], U)).rejects.toThrow('books');
    expect(client.sqls()).toContain('ROLLBACK');
    expect(client.sqls()).not.toContain('COMMIT');
  });

  it('books a return to the supplier with the return the server valued', async () => {
    const client = db({ poItems: [item(P1, 10, 6)] });
    await PurchasingModel.createPurchaseReturn(S, { po_uuid: PO, items: [{ product_uuid: P1, quantity: 2 }] }, U);
    expect(spies.ret).toHaveBeenCalledTimes(1);
    const [c, tenant, args] = spies.ret.mock.calls[0];
    expect(c).toBe(client);
    expect(tenant).toEqual(S);
    expect(args.ret).toMatchObject({ return_uuid: RET });
    expect(args.userId).toBe(U);
    const sqls = client.sqls();
    expect(sqls.indexOf('BOOKED')).toBeLessThan(sqls.indexOf('COMMIT'));
  });
});

describe('POST /api/v1/purchasing/purchase-orders/:po/receive', () => {
  let app;
  beforeEach(() => {
    app = createApp();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(B);
    jest.spyOn(PurchasingModel, 'receiveGoods').mockResolvedValue({ po_uuid: PO, new_status: 'received', items_received: 1 });
  });
  afterEach(() => jest.restoreAllMocks());

  it('accepts a list of items and records the signed-in user as the receiver', async () => {
    const res = await request(app)
      .post(`/api/v1/purchasing/purchase-orders/${PO}/receive`)
      .set(bearer(USER_A, 'grameen_business_tenant'))
      .send({ items: [{ product_uuid: P1, received_quantity: 4 }] });
    expect(res.status).toBe(200);
    expect(PurchasingModel.receiveGoods).toHaveBeenCalledWith(SCOPE, PO, [{ product_uuid: P1, received_quantity: 4 }], USER_A, expect.any(Object));
  });
});

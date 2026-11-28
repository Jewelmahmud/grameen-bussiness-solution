jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const SaleModel = require('../src/models/SaleModel');
const { fakeClient } = require('./helpers/fakeClient');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BIZ_T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S_T = { tenantUuid: T, businessUuid: BIZ_T };
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const P2 = 'cccccccc-cccc-4ccc-8ccc-000000000002';
const ORDER = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const CLIENT_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const U = '11111111-1111-4111-8111-111111111111';

const ITEMS = [{ productId: P1, quantity: 2, unitPrice: 50 }, { productId: P2, quantity: 1, unitPrice: 30 }];
const ORDER_ROW = { order_uuid: ORDER, order_number: 'POS-1', tenant_uuid: T, business_uuid: B, total_amount: '130', paid_amount: '130', due_amount: '0', status: 'completed', payment_status: 'paid' };

function dbWith(extraRules = []) {
  const client = fakeClient([
    ...extraRules,
    [/FROM catalog\.products WHERE tenant_uuid = \$1 AND business_uuid = \$3 AND product_uuid = ANY\(\$2\)/, (p) => p[1].map((id) => ({ product_uuid: id, has_warranty: false, warranty_period: null, warranty_type: null, requires_serial: false }))],
    [/^SELECT warehouse_uuid FROM inventory\.warehouses/, [{ warehouse_uuid: W }]],
    [/^SELECT 1 FROM inventory\.warehouses/, [{}]],
    [/^INSERT INTO sales\.orders/, [ORDER_ROW]],
    [/^UPDATE inventory\.stock/, [{ quantity: '5' }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}

beforeEach(() => pool.connect.mockReset());

describe('SaleModel.createOrder', () => {
  const create = (extra = {}) => SaleModel.createOrder({ tenantUuid: T, businessUuid: BIZ_T, userId: U, items: ITEMS, ...extra });

  it('stores the sales channel, client id and payment method', async () => {
    const db = dbWith();
    await create({ channel: 'grameenbazaar', clientUuid: CLIENT_ID, paymentMethod: 'bkash' });
    const insert = db.find(/^INSERT INTO sales\.orders/)[0];
    expect(insert.sql).toMatch(/channel, client_uuid, payment_method/);
    expect(insert.params).toEqual(expect.arrayContaining(['grameenbazaar', CLIENT_ID, 'bkash']));
  });

  it('rejects a client total that does not match the items, before touching the database', async () => {
    await expect(create({ totalAmount: 1 })).rejects.toMatchObject({ statusCode: 400 });
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it('rejects a line total_price that is not quantity x unit price', () => {
    expect(() => SaleModel.normalizeItem({ productId: P1, quantity: 2, unitPrice: 50, total_price: 1 }, 0))
      .toThrow(/total/i);
  });

  it('rejects a line discount larger than the line', () => {
    expect(() => SaleModel.normalizeItem({ productId: P1, quantity: 1, unitPrice: 50, discount: 51 }, 0))
      .toThrow(/discount/i);
  });

  it('stores the amounts the server computed (order discount subtracted)', async () => {
    const db = dbWith();
    await create({ discountAmount: 30 });
    const p = db.find(/^INSERT INTO sales\.orders/)[0].params;
    expect(p[6]).toBe(130); // subtotal
    expect(p[9]).toBe(100); // total
    expect(p[10]).toBe(100); // paid
  });

  it('defaults the channel to pos', async () => {
    const db = dbWith();
    await create();
    expect(db.find(/^INSERT INTO sales\.orders/)[0].params).toContain('pos');
  });

  it('rejects an unknown channel before touching the database', async () => {
    await expect(create({ channel: 'telepathy' })).rejects.toMatchObject({ statusCode: 400 });
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it('rejects an invalid client id', async () => {
    await expect(create({ clientUuid: 'nope' })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('returns the already stored sale when the same client id is uploaded again', async () => {
    const db = dbWith([[/^SELECT .* FROM sales\.orders WHERE tenant_uuid = \$1 AND client_uuid = \$2/, [ORDER_ROW]]]);
    const order = await create({ clientUuid: CLIENT_ID, deductInventory: true });
    expect(order).toMatchObject({ order_uuid: ORDER, duplicate: true });
    expect(db.find(/^INSERT INTO sales\.orders/)).toEqual([]);
    expect(db.find(/stock_movements/)).toEqual([]);
  });

  it('deducts stock through the ledger: one negative "sale" movement per item, referencing the order', async () => {
    const db = dbWith();
    await create({ deductInventory: true });
    const moves = db.find(/^INSERT INTO inventory\.stock_movements/);
    expect(moves.map((m) => [m.params[1], m.params[3], m.params[4], m.params[6], m.params[7]])).toEqual([
      [P1, 'sale', -2, 'order', ORDER],
      [P2, 'sale', -1, 'order', ORDER],
    ]);
    expect(db.sqls()[0]).toBe('BEGIN');
    expect(db.sqls()).toContain('COMMIT');
  });

  it('does not touch stock when deduction is off', async () => {
    const db = dbWith();
    await create({ deductInventory: false });
    expect(db.find(/stock/)).toEqual([]);
  });

  it('rolls back everything if a stock change fails', async () => {
    const db = dbWith([[/^UPDATE inventory\.stock/, new Error('disk full')]]);
    await expect(create({ deductInventory: true })).rejects.toThrow('disk full');
    expect(db.sqls()).toContain('ROLLBACK');
    expect(db.sqls()).not.toContain('COMMIT');
  });
});

describe('SaleModel.deductInventoryForOrder', () => {
  const orderWithItems = { ...ORDER_ROW, warehouse_uuid: W, items: [{ product_uuid: P1, quantity: '2' }] };

  beforeEach(() => jest.spyOn(SaleModel, 'getOrderByUuid').mockResolvedValue(orderWithItems));
  afterEach(() => jest.restoreAllMocks());

  it('deducts stock once', async () => {
    const db = dbWith([[/FROM inventory\.stock_movements WHERE tenant_uuid = \$1 AND reference_type/, [{ exists: false }]]]);
    await expect(SaleModel.deductInventoryForOrder(S_T, ORDER, U)).resolves.toEqual({ deducted: 1, alreadyDeducted: false });
    expect(db.find(/^INSERT INTO inventory\.stock_movements/)[0].params.slice(3, 5)).toEqual(['sale', -2]);
  });

  it('does nothing the second time (no double deduction)', async () => {
    const db = dbWith([[/FROM inventory\.stock_movements WHERE tenant_uuid = \$1 AND reference_type/, [{ exists: true }]]]);
    await expect(SaleModel.deductInventoryForOrder(S_T, ORDER, U)).resolves.toEqual({ deducted: 0, alreadyDeducted: true });
    expect(db.find(/^INSERT INTO inventory\.stock_movements/)).toEqual([]);
  });
});

describe('SaleModel.applyInventoryChange (POS stock sync)', () => {
  it('sets a counted quantity as an adjustment, in a transaction', async () => {
    const db = dbWith([[/^SELECT quantity FROM inventory\.stock/, [{ quantity: '10' }]]]);
    await SaleModel.applyInventoryChange({ tenantUuid: T, businessUuid: B, productUuid: P1, warehouseUuid: W, change: { absolute: 4 } });
    expect(db.sqls()[0]).toBe('BEGIN');
    expect(db.find(/^INSERT INTO inventory\.stock_movements/)[0].params.slice(3, 5)).toEqual(['adjustment', -6]);
    expect(db.sqls()).toContain('COMMIT');
  });

  it('applies a relative change', async () => {
    const db = dbWith();
    await SaleModel.applyInventoryChange({ tenantUuid: T, businessUuid: B, productUuid: P1, warehouseUuid: W, change: { delta: 3 } });
    expect(db.find(/^INSERT INTO inventory\.stock_movements/)[0].params.slice(3, 5)).toEqual(['adjustment', 3]);
  });
});

describe('SaleModel.createOrder: bookkeeping', () => {
  const Bookkeeper = require('../src/finance/bookkeeper');
  let spy;
  beforeEach(() => { spy = jest.spyOn(Bookkeeper, 'recordSale').mockImplementation(async (c) => { c.log.push({ sql: 'BOOKED' }); return { entry_number: 'JE-1' }; }); });
  afterEach(() => spy.mockRestore());
  const create = (extra = {}) => SaleModel.createOrder({ tenantUuid: T, businessUuid: BIZ_T, userId: U, items: ITEMS, paymentMethod: 'bkash', ...extra });

  it('books a completed sale inside the transaction, before COMMIT, with the server\'s own numbers', async () => {
    const client = dbWith();
    await create();
    expect(spy).toHaveBeenCalledTimes(1);
    const [c, tenant, args] = spy.mock.calls[0];
    expect(c).toBe(client);
    expect(tenant).toEqual(S_T);
    expect(args.order).toMatchObject({ order_uuid: ORDER, order_number: 'POS-1', total_amount: '130' });
    expect(args.order.order_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(args.items.map((i) => [i.productId, i.quantity])).toEqual([[P1, 2], [P2, 1]]);
    expect(args.paymentMethod).toBe('bkash');
    expect(args.userId).toBe(U);
    const sqls = client.sqls();
    expect(sqls.indexOf('BOOKED')).toBeGreaterThan(-1);
    expect(sqls.indexOf('BOOKED')).toBeLessThan(sqls.indexOf('COMMIT'));
  });

  it('rolls the whole sale back when the books cannot be written', async () => {
    spy.mockRejectedValue(new Error('books'));
    const client = dbWith();
    await expect(create()).rejects.toThrow('books');
    expect(client.sqls()).toContain('ROLLBACK');
    expect(client.sqls()).not.toContain('COMMIT');
  });

  it('does not book a sale that is not completed (no revenue yet)', async () => {
    dbWith();
    await create({ status: 'pending' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('does not book a duplicate upload of the same sale', async () => {
    dbWith([[/^SELECT order_uuid, order_number, tenant_uuid, business_uuid/, [ORDER_ROW]]]);
    const out = await create({ clientUuid: CLIENT_ID });
    expect(out.duplicate).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });
});

jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const ReturnModel = require('../src/models/ReturnModel');
const { fakeClient } = require('./helpers/fakeClient');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BIZ_T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S_T = { tenantUuid: T, businessUuid: BIZ_T };
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const O = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const R = '99999999-0000-4000-8000-000000000001';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const P2 = 'cccccccc-cccc-4ccc-8ccc-000000000002';
const U = '11111111-1111-4111-8111-111111111111';

const ORDER = { order_uuid: O, business_uuid: B, warehouse_uuid: W, status: 'completed' };
const ORDER_ITEMS = [
  { id: 1, product_uuid: P1, quantity: '3', unit_price: '50.00' },
  { id: 2, product_uuid: P2, quantity: '1', unit_price: '200.00' },
];

function db({ alreadyReturned = [], returnRow = null, returnItems = [] } = {}) {
  const client = fakeClient([
    [/^SELECT order_uuid, business_uuid, warehouse_uuid, status, sale_type FROM sales\.orders/, [ORDER]],
    [/^SELECT id, product_uuid, quantity, unit_price FROM sales\.order_items/, ORDER_ITEMS],
    [/^SELECT ri\.product_uuid, SUM\(ri\.quantity\)/, alreadyReturned],
    [/^INSERT INTO sales\.returns/, (params) => [{ return_uuid: R, return_number: params[1], status: 'pending', total_amount: params[5] }]],
    [/^SELECT r\.\* FROM sales\.returns r .* FOR UPDATE/, returnRow ? [returnRow] : []],
    [/^SELECT product_uuid, quantity, condition FROM sales\.return_items/, returnItems],
    [/^UPDATE sales\.returns/, (params) => [{ ...(returnRow || {}), return_uuid: R, status: params[2] }]],
    [/^UPDATE inventory\.stock/, [{ quantity: '9' }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}

beforeEach(() => pool.connect.mockReset());

describe('ReturnModel.create', () => {
  const create = (items, extra = {}) => ReturnModel.create({ tenantUuid: T, businessUuid: BIZ_T, orderUuid: O, userId: U, items, reason: 'ত্রুটিপূর্ণ', ...extra });

  it('creates a pending return priced from the original sale, not from the request', async () => {
    const client = db();
    const ret = await create([{ product_uuid: P1, quantity: 2, unit_price: 1 }]);
    expect(ret).toMatchObject({ return_uuid: R, status: 'pending', total_amount: 100 });
    const item = client.find(/^INSERT INTO sales\.return_items/)[0];
    expect(item.params).toEqual([R, 1, P1, 2, 50, 100, 100, null, 'good']);
    expect(client.sqls()).toContain('COMMIT');
  });

  it('dates the return by today in Dhaka, not the database server\'s date', async () => {
    const client = db();
    await create([{ product_uuid: P1, quantity: 1 }]);
    const insert = client.find(/^INSERT INTO sales\.returns/)[0];
    expect(insert.sql).not.toMatch(/CURRENT_DATE/);
    expect(insert.params).toContain(require('../src/warranty/warrantyRules').todayInDhaka());
  });

  it('lists return dates as text (no day shift in JSON)', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await ReturnModel.list({ tenantUuid: T, businessUuid: BIZ_T });
    expect(String(pool.query.mock.calls[0][0])).toMatch(/r\.return_date::text AS return_date/);
  });

  it('does not move stock when the return is created', async () => {
    const client = db();
    await create([{ product_uuid: P1, quantity: 1 }]);
    expect(client.find(/inventory\./)).toEqual([]);
  });

  it('refuses a product that was not in the sale', async () => {
    db();
    await expect(create([{ product_uuid: 'cccccccc-cccc-4ccc-8ccc-000000000009', quantity: 1 }])).rejects.toMatchObject({ statusCode: 400 });
  });

  it('refuses returning more than was sold', async () => {
    db();
    await expect(create([{ product_uuid: P1, quantity: 4 }])).rejects.toMatchObject({ statusCode: 400 });
  });

  it('counts earlier (not rejected) returns of the same sale', async () => {
    const client = db({ alreadyReturned: [{ product_uuid: P1, quantity: '2' }] });
    await expect(create([{ product_uuid: P1, quantity: 2 }])).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^SELECT ri\.product_uuid, SUM/)[0].sql).toMatch(/r\.status <> 'rejected'/);
    expect(client.sqls()).toContain('ROLLBACK');
  });

  it('allows returning the rest after an earlier partial return', async () => {
    db({ alreadyReturned: [{ product_uuid: P1, quantity: '2' }] });
    await expect(create([{ product_uuid: P1, quantity: 1 }])).resolves.toMatchObject({ status: 'pending' });
  });

  it('404s for a sale of another tenant or unknown sale', async () => {
    const client = fakeClient([[/FROM sales\.orders/, []]]);
    pool.connect.mockResolvedValue(client);
    await expect(create([{ product_uuid: P1, quantity: 1 }])).rejects.toMatchObject({ statusCode: 404 });
    expect(client.find(/FROM sales\.orders/)[0].params).toEqual([T, O, BIZ_T]);
  });

  it.each([
    [[]],
    [[{ product_uuid: P1, quantity: 0 }]],
    [[{ product_uuid: 'bad', quantity: 1 }]],
    [[{ product_uuid: P1, quantity: 1, condition: 'exploded' }]],
  ])('rejects invalid items %j before opening a transaction', async (items) => {
    await expect(create(items)).rejects.toMatchObject({ statusCode: 400 });
    expect(pool.connect).not.toHaveBeenCalled();
  });
});

describe('ReturnModel.approve', () => {
  const pending = { return_uuid: R, tenant_uuid: T, order_uuid: O, warehouse_uuid: W, status: 'pending', total_amount: '300' };

  it('puts good items back in stock as sale_return movements and marks the return approved and refunded', async () => {
    const client = db({ returnRow: pending, returnItems: [{ product_uuid: P1, quantity: '2', condition: 'good' }, { product_uuid: P2, quantity: '1', condition: 'damaged' }] });
    const ret = await ReturnModel.approve({ tenantUuid: T, businessUuid: BIZ_T, returnUuid: R, userId: U });
    expect(ret.status).toBe('approved');
    const moves = client.find(/^INSERT INTO inventory\.stock_movements/);
    expect(moves.map((m) => [m.params[1], m.params[3], m.params[4], m.params[6], m.params[7]])).toEqual([
      [P1, 'sale_return', 2, 'return', R],
    ]);
    const update = client.find(/^UPDATE sales\.returns/)[0];
    expect(update.sql).toMatch(/refund_amount = total_amount/);
    expect(update.params).toEqual([T, R, 'approved', U, BIZ_T]);
  });

  it('cannot approve twice (no double restock)', async () => {
    const client = db({ returnRow: { ...pending, status: 'approved' } });
    await expect(ReturnModel.approve({ tenantUuid: T, businessUuid: BIZ_T, returnUuid: R, userId: U })).rejects.toMatchObject({ statusCode: 409 });
    expect(client.find(/stock_movements/)).toEqual([]);
  });

  it('404s for an unknown return', async () => {
    db();
    await expect(ReturnModel.approve({ tenantUuid: T, businessUuid: BIZ_T, returnUuid: R, userId: U })).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('ReturnModel.reject', () => {
  it('rejects a pending return without touching stock', async () => {
    const client = db({ returnRow: { return_uuid: R, status: 'pending' } });
    const ret = await ReturnModel.reject({ tenantUuid: T, businessUuid: BIZ_T, returnUuid: R, userId: U });
    expect(ret.status).toBe('rejected');
    expect(client.find(/inventory\./)).toEqual([]);
  });

  it('cannot reject an approved return', async () => {
    db({ returnRow: { return_uuid: R, status: 'approved' } });
    await expect(ReturnModel.reject({ tenantUuid: T, businessUuid: BIZ_T, returnUuid: R, userId: U })).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('ReturnModel.approve: bookkeeping', () => {
  const Bookkeeper = require('../src/finance/bookkeeper');
  let spy;
  beforeEach(() => { spy = jest.spyOn(Bookkeeper, 'recordSaleRefund').mockImplementation(async (c) => { c.log.push({ sql: 'BOOKED' }); return { entry_number: 'JE-1' }; }); });
  afterEach(() => spy.mockRestore());
  const pending = { return_uuid: R, tenant_uuid: T, order_uuid: O, warehouse_uuid: W, status: 'pending', total_amount: '300' };
  const items = [{ product_uuid: P1, quantity: '2', condition: 'good' }, { product_uuid: P2, quantity: '1', condition: 'damaged' }];

  it('books the refund inside the transaction, with the approved return and its items', async () => {
    const client = db({ returnRow: pending, returnItems: items });
    await ReturnModel.approve({ tenantUuid: T, businessUuid: BIZ_T, returnUuid: R, userId: U });
    expect(spy).toHaveBeenCalledTimes(1);
    const [c, tenant, args] = spy.mock.calls[0];
    expect(c).toBe(client);
    expect(tenant).toEqual(S_T);
    expect(args.ret).toMatchObject({ return_uuid: R, status: 'approved' });
    expect(args.items).toEqual(items);
    expect(args.userId).toBe(U);
    const sqls = client.sqls();
    expect(sqls.indexOf('BOOKED')).toBeLessThan(sqls.indexOf('COMMIT'));
    expect(sqls.indexOf('BOOKED')).toBeGreaterThan(sqls.findIndex((x) => /^UPDATE sales\.returns/.test(x)));
  });

  it('rolls the approval (stock and all) back when the books cannot be written', async () => {
    spy.mockRejectedValue(new Error('books'));
    const client = db({ returnRow: pending, returnItems: items });
    await expect(ReturnModel.approve({ tenantUuid: T, businessUuid: BIZ_T, returnUuid: R, userId: U })).rejects.toThrow('books');
    expect(client.sqls()).toContain('ROLLBACK');
    expect(client.sqls()).not.toContain('COMMIT');
  });

  it('a rejected return books nothing', async () => {
    db({ returnRow: pending });
    await ReturnModel.reject({ tenantUuid: T, businessUuid: BIZ_T, returnUuid: R, userId: U });
    expect(spy).not.toHaveBeenCalled();
  });
});

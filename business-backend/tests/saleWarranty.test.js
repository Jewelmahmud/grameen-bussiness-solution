jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const SaleModel = require('../src/models/SaleModel');
const { fakeClient } = require('./helpers/fakeClient');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BIZ_T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S_T = { tenantUuid: T, businessUuid: BIZ_T };
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const PHONE = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const RICE = 'cccccccc-cccc-4ccc-8ccc-000000000002';
const ORDER = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const CLIENT_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const U = '11111111-1111-4111-8111-111111111111';
const IMEI = '352099001761481';

const PRODUCTS = [
  { product_uuid: PHONE, has_warranty: true, warranty_period: 12, warranty_type: 'company', requires_serial: true },
  { product_uuid: RICE, has_warranty: false, warranty_period: null, warranty_type: null, requires_serial: false },
];
const ORDER_ROW = {
  order_uuid: ORDER, order_number: 'POS-1', tenant_uuid: T, business_uuid: B, total_amount: '100',
  paid_amount: '100', due_amount: '0', status: 'completed', payment_status: 'paid', order_date: new Date(2026, 10, 19),
};

function dbWith(extra = [], products = PRODUCTS) {
  let n = 0;
  const client = fakeClient([
    ...extra,
    [/FROM catalog\.products WHERE tenant_uuid = \$1 AND business_uuid = \$3 AND product_uuid = ANY\(\$2\)/, products],
    [/^SELECT warehouse_uuid FROM inventory\.warehouses/, [{ warehouse_uuid: W }]],
    [/^INSERT INTO sales\.orders/, [ORDER_ROW]],
    [/^INSERT INTO sales\.order_items/, () => [{ id: 70 + (n += 1) }]],
    [/^INSERT INTO warranty\.warranties/, (p) => [{ warranty_uuid: `w-${p[1]}`, warranty_number: p[1], expiry_date: p[13], serial_number: p[8], imei: p[9] }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}

// Sales are dated by the Bangladesh calendar; pin "now" to midday 2026-11-19 in Dhaka.
beforeEach(() => {
  pool.connect.mockReset();
  jest.useFakeTimers({ now: new Date('2026-11-19T06:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
});
afterEach(() => jest.useRealTimers());

const sell = (items, extra = {}) => SaleModel.createOrder({
  tenantUuid: T, businessUuid: BIZ_T, userId: U, items, customerInfo: { name: 'রহিম', phone: '+880 1712-345678' }, ...extra,
});

describe('warranties at sale time', () => {
  it('creates one warranty per unit with dates from the sale and the customer contact', async () => {
    const db = dbWith();
    const res = await sell([{ productId: PHONE, quantity: 2, unitPrice: 50, serials: [{ imei: IMEI }, { serial_number: 'SN-2' }] }]);

    const ws = db.find(/^INSERT INTO warranty\.warranties/);
    expect(ws).toHaveLength(2);
    const cols = ws[0].sql.match(/\(([^)]*)\) VALUES/)[1].split(',').map((c) => c.trim());
    const row = (i) => Object.fromEntries(cols.map((c, k) => [c, ws[i].params[k]]));
    expect(row(0)).toMatchObject({
      tenant_uuid: T, order_uuid: ORDER, order_item_id: 71, product_uuid: PHONE, warranty_type: 'company', warranty_period: 12,
      start_date: '2026-11-19', expiry_date: '2027-11-19', status: 'active', imei: IMEI, serial_number: null,
      customer_name: 'রহিম', customer_phone: '1712345678', created_by_uuid: U,
    });
    expect(row(1)).toMatchObject({ serial_number: 'SN-2', imei: null });
    expect(row(0).warranty_number).toMatch(/^WAR-/);
    expect(row(0).warranty_number).not.toBe(row(1).warranty_number);

    expect(res.items[0].warranties).toHaveLength(2);
  });

  it('fills the warranty columns on the sale line', async () => {
    const db = dbWith();
    await sell([{ productId: PHONE, quantity: 1, unitPrice: 50, serials: [{ imei: IMEI }] }]);
    const line = db.find(/^INSERT INTO sales\.order_items/)[0];
    expect(line.sql).toMatch(/has_warranty, warranty_months, warranty_expiry_date/);
    expect(line.params).toEqual(expect.arrayContaining([true, 12, '2027-11-19']));
  });

  it('leaves products without warranty as before', async () => {
    const db = dbWith();
    const res = await sell([{ productId: RICE, quantity: 3, unitPrice: 10 }]);
    expect(db.find(/^INSERT INTO warranty\.warranties/)).toHaveLength(0);
    expect(db.find(/^INSERT INTO sales\.order_items/)[0].params).toEqual(expect.arrayContaining([false, null, null]));
    expect(res.items[0].warranties).toEqual([]);
  });

  it('looks products up for the caller\'s tenant only', async () => {
    const db = dbWith();
    await sell([{ productId: RICE, quantity: 1, unitPrice: 10 }]);
    const q = db.find(/FROM catalog\.products/)[0];
    expect(q.params[0]).toBe(T);
    expect(q.params[1]).toEqual([RICE]);
  });

  it('rejects a serial-required product sold without serials, before the order is written', async () => {
    const db = dbWith();
    await expect(sell([{ productId: PHONE, quantity: 1, unitPrice: 50 }]))
      .rejects.toMatchObject({ statusCode: 400, message: 'Serial or IMEI needed for each unit (1)' });
    expect(db.find(/^INSERT INTO sales\.orders/)).toHaveLength(0);
    expect(db.sqls()).toContain('ROLLBACK');
  });

  it('rejects a product that is not in this tenant\'s catalog', async () => {
    dbWith([], [PRODUCTS[1]]);
    await expect(sell([{ productId: PHONE, quantity: 1, unitPrice: 50, serials: [{ imei: IMEI }] }]))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('turns an active-IMEI clash into 409', async () => {
    const clash = Object.assign(new Error('duplicate key'), { code: '23505', constraint: 'uq_warranties_active_imei' });
    dbWith([[/^INSERT INTO warranty\.warranties/, clash]]);
    await expect(sell([{ productId: PHONE, quantity: 1, unitPrice: 50, serials: [{ imei: IMEI }] }], { clientUuid: CLIENT_ID }))
      .rejects.toMatchObject({ statusCode: 409, message: 'This IMEI already has an active warranty' });
  });

  it('expires an old, past-expiry warranty on the same IMEI before writing the new one (resale)', async () => {
    const db = dbWith();
    await sell([{ productId: PHONE, quantity: 1, unitPrice: 50, serials: [{ imei: IMEI }] }]);
    const sqls = db.sqls();
    const expireAt = sqls.findIndex((s) => /^UPDATE warranty\.warranties SET status = 'expired'/.test(s));
    const insertAt = sqls.findIndex((s) => /^INSERT INTO warranty\.warranties/.test(s));
    expect(expireAt).toBeGreaterThan(-1);
    expect(expireAt).toBeLessThan(insertAt);
    const upd = db.log[expireAt];
    expect(upd.sql).toMatch(/tenant_uuid = \$1 AND imei = \$2 AND status = 'active' AND expiry_date < \$3/);
    expect(upd.params).toEqual([T, IMEI, '2026-11-19']);
  });

  it('dates the sale by the Bangladesh calendar, not the database clock', async () => {
    jest.setSystemTime(new Date('2026-11-30T19:30:00Z')); // 01:30 on Dec 1 in Dhaka
    const db = dbWith([], PRODUCTS);
    await sell([{ productId: RICE, quantity: 1, unitPrice: 10 }]);
    const order = db.find(/^INSERT INTO sales\.orders/)[0];
    expect(order.sql).not.toMatch(/CURRENT_DATE/);
    expect(order.params).toContain('2026-12-01');
  });

  it('caps a very long customer name instead of failing the sale', async () => {
    const db = dbWith();
    await sell([{ productId: PHONE, quantity: 1, unitPrice: 50, serials: [{ imei: IMEI }] }], { customerInfo: { name: 'ক'.repeat(300) } });
    const w = db.find(/^INSERT INTO warranty\.warranties/)[0];
    expect(w.params[5]).toHaveLength(255);
  });

  it('a retried upload returns the stored sale without product or warranty work', async () => {
    const db = dbWith([[/^SELECT .* FROM sales\.orders WHERE tenant_uuid = \$1 AND client_uuid = \$2/, [ORDER_ROW]]]);
    const res = await sell([{ productId: PHONE, quantity: 1, unitPrice: 50, serials: [{ imei: IMEI }] }], { clientUuid: CLIENT_ID });
    expect(res.duplicate).toBe(true);
    expect(db.find(/FROM catalog\.products/)).toHaveLength(0);
    expect(db.find(/^INSERT INTO warranty\.warranties/)).toHaveLength(0);
  });
});

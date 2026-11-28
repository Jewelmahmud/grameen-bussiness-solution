const StockLedger = require('../src/inventory/stockLedger');
const { fakeClient } = require('./helpers/fakeClient');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const P = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const O = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const U = '11111111-1111-4111-8111-111111111111';

const base = {
  tenantUuid: T, businessUuid: B, productUuid: P, warehouseUuid: W,
  type: 'sale', referenceType: 'order', referenceUuid: O, userId: U,
};

describe('StockLedger.applyDelta', () => {
  it('creates the stock row if needed, changes the quantity and records a signed movement with the new balance', async () => {
    const client = fakeClient([[/^UPDATE inventory\.stock/, [{ quantity: '7.000' }]]]);
    await expect(StockLedger.applyDelta(client, { ...base, delta: -3 })).resolves.toEqual({ delta: -3, balance: 7 });

    const [upsert, update, movement] = client.log;
    expect(upsert.sql).toMatch(/^INSERT INTO inventory\.stock \(tenant_uuid, business_uuid, product_uuid, variant_uuid, warehouse_uuid, quantity\)/);
    // variant_uuid is NULL for simple products and NULLs never conflict in a unique index,
    // so the row is only inserted when no matching row exists.
    expect(upsert.sql).toMatch(/WHERE NOT EXISTS .*variant_uuid IS NOT DISTINCT FROM \$4/);
    expect(upsert.params).toEqual([T, B, P, null, W]);
    expect(update.sql).toMatch(/SET quantity = quantity \+ \$5/);
    expect(update.sql).toMatch(/RETURNING quantity/);
    expect(update.params).toEqual([T, P, W, null, -3]);
    expect(movement.sql).toMatch(/^INSERT INTO inventory\.stock_movements/);
    expect(movement.params).toEqual([T, P, W, 'sale', -3, 7, 'order', O, null, U]);
  });

  it.each([[0], [NaN], ['abc']])('refuses a delta of %p', async (delta) => {
    const client = fakeClient();
    await expect(StockLedger.applyDelta(client, { ...base, delta })).rejects.toThrow(/delta/i);
    expect(client.log).toEqual([]);
  });

  it.each(['tenantUuid', 'productUuid', 'warehouseUuid'])('refuses an invalid %s', async (key) => {
    const client = fakeClient();
    await expect(StockLedger.applyDelta(client, { ...base, delta: 1, [key]: 'x' })).rejects.toThrow();
    expect(client.log).toEqual([]);
  });

  it.each(['sale', 'sale_return', 'purchase', 'adjustment', 'transfer_in', 'transfer_out', 'opening'])('accepts the %s movement type', async (type) => {
    const client = fakeClient([[/^UPDATE inventory\.stock/, [{ quantity: '1' }]]]);
    await expect(StockLedger.applyDelta(client, { ...base, type, delta: 1 })).resolves.toBeTruthy();
  });

  it('refuses an unknown movement type', async () => {
    await expect(StockLedger.applyDelta(fakeClient(), { ...base, type: 'magic', delta: 1 })).rejects.toThrow(/type/i);
  });
});

describe('StockLedger.setQuantity (stock count)', () => {
  it('records the difference between the counted and the current quantity', async () => {
    const client = fakeClient([
      [/^SELECT quantity FROM inventory\.stock .* FOR UPDATE/, [{ quantity: '10' }]],
      [/^UPDATE inventory\.stock/, [{ quantity: '4' }]],
    ]);
    await expect(StockLedger.setQuantity(client, { ...base, type: 'adjustment', quantity: 4 })).resolves.toEqual({ delta: -6, balance: 4 });
    expect(client.find(/^INSERT INTO inventory\.stock_movements/)[0].params[4]).toBe(-6);
  });

  it('records nothing when the count matches', async () => {
    const client = fakeClient([[/^SELECT quantity FROM inventory\.stock/, [{ quantity: '4' }]]]);
    await expect(StockLedger.setQuantity(client, { ...base, type: 'adjustment', quantity: 4 })).resolves.toEqual({ delta: 0, balance: 4 });
    expect(client.find(/stock_movements/)).toEqual([]);
  });

  it('refuses a negative count', async () => {
    await expect(StockLedger.setQuantity(fakeClient(), { ...base, type: 'adjustment', quantity: -1 })).rejects.toThrow();
  });
});

describe('StockLedger.hasMovementsFor', () => {
  it('tells whether a document already moved stock', async () => {
    const yes = fakeClient([[/FROM inventory\.stock_movements/, [{ exists: true }]]]);
    await expect(StockLedger.hasMovementsFor(yes, T, 'order', O)).resolves.toBe(true);
    expect(yes.log[0].params).toEqual([T, 'order', O]);
    const no = fakeClient([[/FROM inventory\.stock_movements/, [{ exists: false }]]]);
    await expect(StockLedger.hasMovementsFor(no, T, 'order', O)).resolves.toBe(false);
  });
});

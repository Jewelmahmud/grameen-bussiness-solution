/**
 * Found in the 2026-11-20 browser check:
 * - creating a warehouse without business_uuid failed (column is NOT NULL) → use the tenant's primary business;
 * - adjustments: the route validates warehouse_uuid but the model read warehouseUuid;
 * - applying an adjustment wrote inventory.stock without business_uuid (fails) and bypassed the stock ledger.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));
jest.mock('../src/utils/safeQuery', () => ({ execute: jest.fn(), transaction: jest.fn() }));

const SafeQuery = require('../src/utils/safeQuery');
const StockLedger = require('../src/inventory/stockLedger');
const InventoryModel = require('../src/models/InventoryModel');
const { fakeClient } = require('./helpers/fakeClient');

const TENANT = '11111111-2222-4333-8444-000000000001';
const BIZ = '11111111-2222-4333-8444-000000000002';
const WH = '11111111-2222-4333-8444-000000000003';
const PROD = '11111111-2222-4333-8444-000000000004';
const ADJ = '11111111-2222-4333-8444-000000000005';
const USER = '11111111-2222-4333-8444-000000000006';

afterEach(() => { jest.restoreAllMocks(); SafeQuery.execute.mockReset(); SafeQuery.transaction.mockReset(); });

describe('InventoryModel.createWarehouse', () => {
  it("uses the tenant's primary business when none is given", async () => {
    SafeQuery.execute.mockImplementation(async (sql) => {
      if (/FROM business\.businesses/.test(sql)) return { rows: [{ business_uuid: BIZ }] };
      if (/COUNT/i.test(sql)) return { rows: [{ cnt: 0 }] };
      return { rows: [{ warehouse_uuid: WH }] };
    });
    await InventoryModel.createWarehouse(TENANT, { name: 'Shop 2' });
    const insert = SafeQuery.execute.mock.calls.find(([sql]) => /INSERT INTO inventory\.warehouses/.test(sql));
    expect(insert[1][1]).toBe(BIZ);
  });

  it('asks to set up the business first when the tenant has none', async () => {
    SafeQuery.execute.mockImplementation(async (sql) => (/FROM business\.businesses/.test(sql) ? { rows: [] } : { rows: [{ cnt: 0 }] }));
    await expect(InventoryModel.createWarehouse(TENANT, { name: 'Shop 2' })).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('InventoryModel.createAdjustment', () => {
  it('accepts warehouse_uuid (the name the route validates)', async () => {
    const client = fakeClient([[/INSERT INTO inventory\.stock_adjustments/, [{ adjustment_uuid: ADJ }]]]);
    SafeQuery.transaction.mockImplementation((fn) => fn(client));
    await InventoryModel.createAdjustment(TENANT, { warehouse_uuid: WH, items: [{ product_uuid: PROD, adjusted_quantity: 3 }] });
    expect(client.find(/INSERT INTO inventory\.stock_adjustments/)[0].params[1]).toBe(WH);
  });
});

describe('InventoryModel.applyAdjustment', () => {
  it('moves stock through the ledger with the warehouse business', async () => {
    const client = fakeClient([
      [/FROM inventory\.stock_adjustments/, [{ adjustment_uuid: ADJ, warehouse_uuid: WH, business_uuid: BIZ, approved_by_uuid: null }]],
      [/FROM inventory\.stock_adjustment_items/, [{ product_uuid: PROD, variant_uuid: null, difference: '3' }]],
      [/UPDATE inventory\.stock_adjustments/, [{ adjustment_uuid: ADJ, approved_by_uuid: USER }]],
    ]);
    SafeQuery.transaction.mockImplementation((fn) => fn(client));
    const ledger = jest.spyOn(StockLedger, 'applyDelta').mockResolvedValue({ delta: 3, balance: 3 });

    await InventoryModel.applyAdjustment(TENANT, ADJ, USER);

    expect(ledger).toHaveBeenCalledWith(client, expect.objectContaining({
      tenantUuid: TENANT, businessUuid: BIZ, productUuid: PROD, warehouseUuid: WH, variantUuid: null,
      delta: 3, type: 'adjustment', referenceType: 'adjustment', referenceUuid: ADJ, userId: USER,
    }));
    expect(client.find(/INSERT INTO inventory\.stock \(/)).toHaveLength(0);
    expect(client.find(/UPDATE inventory\.stock SET/)).toHaveLength(0);
  });
});

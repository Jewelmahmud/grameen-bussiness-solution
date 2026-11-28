jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
const StockLedger = require('../src/inventory/stockLedger');
const InventoryModel = require('../src/models/InventoryModel');
const inventoryRules = require('../src/inventory/inventoryRules');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };
const WH_1 = 'a1111111-1111-4111-8111-111111111111';
const WH_2 = 'a2222222-2222-4222-8222-222222222222';
const PROD_1 = 'd1111111-1111-4111-8111-111111111111';
const PROD_2 = 'd2222222-2222-4222-8222-222222222222';

afterEach(() => jest.restoreAllMocks());

describe('inventoryRules pure logic', () => {
  it('planTransfer rejects identical warehouses or non-positive quantities and normalizes items', () => {
    expect(() => inventoryRules.planTransfer({
      from_warehouse_uuid: WH_1,
      to_warehouse_uuid: WH_1,
      items: [{ product_uuid: PROD_1, quantity: 2 }],
    })).toThrow(/একই হতে পারবে না/);

    expect(() => inventoryRules.planTransfer({
      from_warehouse_uuid: WH_1,
      to_warehouse_uuid: WH_2,
      items: [{ product_uuid: PROD_1, quantity: 0 }],
    })).toThrow();

    const plan = inventoryRules.planTransfer({
      from_warehouse_uuid: WH_1,
      to_warehouse_uuid: WH_2,
      items: [
        { product_uuid: PROD_1, quantity: 2 },
        { product_uuid: PROD_1, quantity: 3 },
      ],
      notes: 'দোকানে পাঠানো হলো',
    });
    expect(plan.items).toEqual([{ product_uuid: PROD_1, variant_uuid: null, quantity: 5 }]);
  });

  it('planStockCount computes current, counted, and difference from server balances', () => {
    const map = new Map([[`${PROD_1}:`, 10], [`${PROD_2}:`, 4]]);
    const planned = inventoryRules.planStockCount([
      { product_uuid: PROD_1, counted_quantity: 7, notes: 'ক্ষতি' },
      { product_uuid: PROD_2, counted_quantity: 6 },
    ], map);
    expect(planned).toEqual([
      { product_uuid: PROD_1, variant_uuid: null, current_quantity: 10, adjusted_quantity: 7, difference: -3, notes: 'ক্ষতি' },
      { product_uuid: PROD_2, variant_uuid: null, current_quantity: 4, adjusted_quantity: 6, difference: 2, notes: null },
    ]);
  });

  it('computeReorderShortfall, classifyDeadStock, and computeWeightedValuation calculate expected numbers', () => {
    const alert = inventoryRules.computeReorderShortfall({
      product_uuid: PROD_1,
      available_quantity: 2,
      alert_quantity: 10,
      cost_price: 50,
    });
    expect(alert.shortfall).toBe(8);
    expect(alert.severity).toBe('low_stock');

    const dead = inventoryRules.classifyDeadStock([
      { product_uuid: PROD_1, name: 'Old Oil', quantity: 10, cost_price: 80, last_sold_at: '2026-08-01' },
      { product_uuid: PROD_2, name: 'Fresh Rice', quantity: 10, cost_price: 60, last_sold_at: '2026-11-20' },
    ], { days: 60, today: '2026-11-26' });
    expect(dead).toHaveLength(1);
    expect(dead[0].product_uuid).toBe(PROD_1);
    expect(dead[0].stuck_value).toBe(800);

    const val = inventoryRules.computeWeightedValuation([
      { warehouse_uuid: WH_1, warehouse_name: 'Main', product_uuid: PROD_1, product_name: 'Oil', quantity: 10, cost_price: 80, price: 100 },
      { warehouse_uuid: WH_2, warehouse_name: 'Shop', product_uuid: PROD_2, product_name: 'Rice', quantity: 5, cost_price: 50, price: 70 },
    ]);
    expect(val.total_units).toBe(15);
    expect(val.total_cost_value).toBe(1050);
    expect(val.total_retail_value).toBe(1350);
    expect(val.warehouses).toHaveLength(2);
  });
});

describe('InventoryModel Core & Transfers', () => {
  it('getStockList uses p.alert_quantity (not non-existent reorder_point) when low_stock is requested', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    await InventoryModel.getStockList(SCOPE_A, { showLowStock: true });
    const [sql, params] = spy.mock.calls[0];
    expect(sql).not.toMatch(/reorder_point/);
    expect(sql).toMatch(/alert_quantity/);
    expect(params).toContain(BIZ_A);
  });

  it('createTransfer executes atomic transfer_out and transfer_in through StockLedger.applyDelta and rejects insufficient stock', async () => {
    const client = fakeClient([
      [/FROM inventory\.warehouses/, [
        { warehouse_uuid: WH_1, name: 'গুদাম ১', is_active: true },
        { warehouse_uuid: WH_2, name: 'শপ ২', is_active: true },
      ]],
      [/FROM catalog\.products/, [{ product_uuid: PROD_1, name: 'মধু', sku: 'H-1' }]],
      [/SELECT pg_advisory_xact_lock/, [{}]],
      [/COUNT\(DISTINCT reference_uuid\)/, [{ cnt: '2' }]],
      [/SELECT COALESCE\(available_quantity, quantity, 0\) AS qty FROM inventory\.stock/, [{ qty: '10' }]],
    ]);
    jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(client));
    const ledger = jest.spyOn(StockLedger, 'applyDelta')
      .mockResolvedValueOnce({ delta: -4, balance: 6 })
      .mockResolvedValueOnce({ delta: 4, balance: 4 });

    const out = await InventoryModel.createTransfer(SCOPE_A, {
      from_warehouse_uuid: WH_1,
      to_warehouse_uuid: WH_2,
      items: [{ product_uuid: PROD_1, quantity: 4 }],
      notes: 'দোকানে স্থানান্তর',
    }, USER_A);

    expect(out.transfer_number).toMatch(/^TRF-\d{6}-0003$/);
    expect(ledger).toHaveBeenCalledTimes(2);
    expect(ledger.mock.calls[0][1]).toMatchObject({ type: 'transfer_out', warehouseUuid: WH_1, delta: -4 });
    expect(ledger.mock.calls[1][1]).toMatchObject({ type: 'transfer_in', warehouseUuid: WH_2, delta: 4 });

    // Now simulate insufficient stock (qty = 1, transfer 4)
    const lowClient = fakeClient([
      [/FROM inventory\.warehouses/, [
        { warehouse_uuid: WH_1, name: 'গুদাম ১', is_active: true },
        { warehouse_uuid: WH_2, name: 'শপ ২', is_active: true },
      ]],
      [/FROM catalog\.products/, [{ product_uuid: PROD_1, name: 'মধু', sku: 'H-1' }]],
      [/SELECT pg_advisory_xact_lock/, [{}]],
      [/COUNT\(DISTINCT reference_uuid\)/, [{ cnt: '2' }]],
      [/SELECT COALESCE\(available_quantity, quantity, 0\) AS qty FROM inventory\.stock/, [{ qty: '1' }]],
    ]);
    jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(lowClient));
    await expect(InventoryModel.createTransfer(SCOPE_A, {
      from_warehouse_uuid: WH_1,
      to_warehouse_uuid: WH_2,
      items: [{ product_uuid: PROD_1, quantity: 4 }],
    }, USER_A)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('routes enforce stock_transfer feature gate on /transfers and serve alerts & reports', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({
      code: 'starter',
      features: ['inventory'],
      limits: {},
    });

    const app = createApp();
    const locked = await request(app)
      .get('/api/v1/inventory/transfers')
      .set(bearer(USER_A, 'grameen_business_tenant'));
    expect(locked.status).toBe(403);

    PlanModel.getForTenant.mockResolvedValue({
      code: 'byabshayi',
      features: ['inventory', 'warehouses', 'stock_transfer'],
      limits: {},
    });
    jest.spyOn(InventoryModel, 'listTransfers').mockResolvedValue([{ transfer_uuid: 't-1', transfer_number: 'TRF-202611-0001' }]);
    jest.spyOn(InventoryModel, 'listLowStockAlerts').mockResolvedValue([{ product_uuid: PROD_1, shortfall: 5 }]);
    jest.spyOn(InventoryModel, 'getDeadStockReport').mockResolvedValue([]);
    jest.spyOn(InventoryModel, 'getWeightedValuation').mockResolvedValue({ total_cost_value: 1000, warehouses: [], items: [] });

    const trfRes = await request(app).get('/api/v1/inventory/transfers').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(trfRes.status).toBe(200);
    expect(trfRes.body.data).toHaveLength(1);

    const lowRes = await request(app).get('/api/v1/inventory/alerts/low-stock').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(lowRes.status).toBe(200);
    const deadRes = await request(app).get('/api/v1/inventory/reports/dead-stock?days=90').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(deadRes.status).toBe(200);
    const valRes = await request(app).get('/api/v1/inventory/reports/valuation').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(valRes.status).toBe(200);
  });
});

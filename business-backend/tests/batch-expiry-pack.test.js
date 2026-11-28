jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
const StockLedger = require('../src/inventory/stockLedger');
const Bookkeeper = require('../src/finance/bookkeeper');
const batchRules = require('../src/inventory/batchRules');
const BatchExpiryModel = require('../src/models/BatchExpiryModel');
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
const PROD_1 = 'd1111111-1111-4111-8111-111111111111';
const BATCH_1 = 'e1111111-1111-4111-8111-111111111111';

afterEach(() => jest.restoreAllMocks());

describe('batchRules pure FEFO & expiry logic', () => {
  it('classifyBatchExpiry distinguishes expired, expiring_soon, ok, and no_expiry', () => {
    expect(batchRules.classifyBatchExpiry('2026-11-20', '2026-11-26', 30)).toEqual({
      status: 'expired', days_remaining: -6,
    });
    expect(batchRules.classifyBatchExpiry('2026-12-10', '2026-11-26', 30)).toEqual({
      status: 'expiring_soon', days_remaining: 14,
    });
    expect(batchRules.classifyBatchExpiry('2027-06-01', '2026-11-26', 30).status).toBe('ok');
    expect(batchRules.classifyBatchExpiry(null, '2026-11-26', 30)).toEqual({
      status: 'no_expiry', days_remaining: null,
    });
  });

  it('sortFefo puts earliest expiry_date first and earliestActiveBatch skips zero-qty batches', () => {
    const batches = [
      { batch_id: 'b2', batch_number: 'B-LATE', expiry_date: '2027-02-01', quantity: 10 },
      { batch_id: 'b0', batch_number: 'B-EMPTY', expiry_date: '2026-11-01', quantity: 0 },
      { batch_id: 'b1', batch_number: 'B-SOON', expiry_date: '2026-12-05', quantity: 5 },
      { batch_id: 'b3', batch_number: 'B-NONE', expiry_date: null, quantity: 3 },
    ];
    const sorted = batchRules.sortFefo(batches);
    expect(sorted.map((b) => b.batch_number)).toEqual(['B-EMPTY', 'B-SOON', 'B-LATE', 'B-NONE']);
    expect(batchRules.earliestActiveBatch(batches).batch_number).toBe('B-SOON');
  });

  it('normalizeBatches supports legacy single-batch product columns seamlessly', () => {
    const legacy = batchRules.normalizeBatches({
      batch_number: 'LOT-99',
      manufacture_date: '2026-01-01',
      expiry_date: '2026-12-31',
      stock_quantity: '12',
      attributes: {},
    });
    expect(legacy).toHaveLength(1);
    expect(legacy[0]).toMatchObject({ batch_id: 'primary', batch_number: 'LOT-99', quantity: 12 });
  });

  it('validateBatchInput rejects manufacture_date after expiry_date', () => {
    expect(() => batchRules.validateBatchInput({
      batch_number: 'LOT-1',
      manufacture_date: '2027-01-01',
      expiry_date: '2026-12-01',
      quantity: 5,
    })).toThrow(/উৎপাদনের তারিখ/);
  });
});

describe('BatchExpiryModel & Pack Routes', () => {
  it('addBatch saves JSONB batch + syncs FEFO columns + calls StockLedger.applyDelta', async () => {
    const client = fakeClient([
      [/FROM catalog\.products[\s\S]*FOR UPDATE/, [{
        product_uuid: PROD_1,
        name: 'নাপা ৫০০ মি.গ্রা.',
        sku: 'NAPA-500',
        cost_price: '1.20',
        attributes: {},
        batch_number: null,
        manufacture_date: null,
        expiry_date: null,
      }]],
      [/FROM inventory\.warehouses/, [{ warehouse_uuid: WH_1, name: 'প্রধান ফার্মেসি' }]],
      [/UPDATE catalog\.products/, [{}]],
    ]);
    jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(client));
    const ledger = jest.spyOn(StockLedger, 'applyDelta').mockResolvedValue({ delta: 50, balance: 50 });

    const created = await BatchExpiryModel.addBatch(SCOPE_A, {
      product_uuid: PROD_1,
      batch_number: 'NP-2026-A',
      manufacture_date: '2026-06-01',
      expiry_date: '2026-12-10',
      quantity: 50,
      warehouse_uuid: WH_1,
    }, USER_A);

    expect(created.batch_number).toBe('NP-2026-A');
    expect(ledger).toHaveBeenCalledWith(client, expect.objectContaining({
      tenantUuid: TENANT_A,
      businessUuid: BIZ_A,
      productUuid: PROD_1,
      warehouseUuid: WH_1,
      delta: 50,
      type: 'opening',
    }));
    const upd = client.find(/UPDATE catalog\.products/)[0];
    expect(upd.params[3]).toBe('NP-2026-A');
    expect(upd.params[5]).toBe('2026-12-10');
  });

  it('writeOffBatch deducts expired stock via StockLedger (damage) and records Bookkeeper write-off', async () => {
    const client = fakeClient([
      [/FROM catalog\.products[\s\S]*FOR UPDATE/, [{
        product_uuid: PROD_1,
        name: 'সিরাপ',
        sku: 'SYR-1',
        cost_price: '50.00',
        attributes: {
          batches: [{
            batch_id: BATCH_1,
            batch_number: 'EXP-01',
            manufacture_date: '2025-01-01',
            expiry_date: '2026-10-01',
            quantity: 10,
            warehouse_uuid: WH_1,
          }],
        },
        batch_number: 'EXP-01',
        manufacture_date: '2025-01-01',
        expiry_date: '2026-10-01',
      }]],
      [/FROM inventory\.warehouses/, [{ warehouse_uuid: WH_1 }]],
      [/UPDATE catalog\.products/, [{}]],
    ]);
    jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(client));
    const ledger = jest.spyOn(StockLedger, 'applyDelta').mockResolvedValue({ delta: -10, balance: 0 });
    jest.spyOn(Bookkeeper, 'enabled').mockResolvedValue(true);
    const postEntry = jest.spyOn(Bookkeeper, 'post').mockResolvedValue({ entry_uuid: 'je-wo' });

    const out = await BatchExpiryModel.writeOffBatch(SCOPE_A, PROD_1, BATCH_1, { reason: 'মেয়াদ উত্তীর্ণ' }, USER_A);
    expect(out.written_off_quantity).toBe(10);
    expect(out.write_off_value).toBe(500);
    expect(ledger).toHaveBeenCalledWith(client, expect.objectContaining({
      delta: -10,
      type: 'damage',
      referenceType: 'batch_write_off',
    }));
    expect(postEntry).toHaveBeenCalled();
  });

  it('routes require batch_expiry feature gate and serve /batches endpoints', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({
      code: 'dokandar',
      features: ['inventory'],
      limits: {},
    });

    const app = createApp();
    const denied = await request(app)
      .get('/api/v1/inventory/batches')
      .set(bearer(USER_A, 'grameen_business_tenant'));
    expect(denied.status).toBe(403);

    PlanModel.getForTenant.mockResolvedValue({
      code: 'byabshayi',
      features: ['inventory', 'batch_expiry'],
      limits: {},
    });
    jest.spyOn(BatchExpiryModel, 'listBatches').mockResolvedValue({
      today: '2026-11-26',
      soon_days: 30,
      summary: { total_batches: 1, expired_count: 0, expiring_soon_count: 1, ok_count: 0, total_value: 500 },
      items: [{ batch_id: BATCH_1, batch_number: 'NP-1', product_name: 'নাপা', status: 'expiring_soon' }],
    });

    const ok = await request(app)
      .get('/api/v1/inventory/batches')
      .set(bearer(USER_A, 'grameen_business_tenant'));
    expect(ok.status).toBe(200);
    expect(ok.body.data.items).toHaveLength(1);
  });
});

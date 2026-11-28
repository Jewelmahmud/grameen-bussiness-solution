jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
const posSyncRules = require('../src/pos/posSyncRules');
const PosSyncModel = require('../src/models/PosSyncModel');
const SaleModel = require('../src/models/SaleModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };
const PROD_1 = '11111111-1111-4111-8111-111111111111';
const CLIENT_1 = 'c1111111-1111-4111-8111-111111111111';
const CLIENT_2 = 'c2222222-2222-4222-8222-222222222222';
const ORD_1 = 'd1111111-1111-4111-8111-111111111111';

afterEach(() => jest.restoreAllMocks());

describe('posSyncRules pure logic', () => {
  it('parseSyncCursor accepts empty/valid ISO timestamps and rejects invalid strings', () => {
    expect(posSyncRules.parseSyncCursor(null)).toBeNull();
    expect(posSyncRules.parseSyncCursor('')).toBeNull();
    expect(posSyncRules.parseSyncCursor('2026-11-28T10:00:00.000Z')).toBe('2026-11-28T10:00:00.000Z');
    expect(() => posSyncRules.parseSyncCursor('not-a-date')).toThrow(/অবৈধ/);
  });

  it('normalizeDeltaLimit clamps between 1 and 500', () => {
    expect(posSyncRules.normalizeDeltaLimit(undefined)).toBe(200);
    expect(posSyncRules.normalizeDeltaLimit(0)).toBe(200);
    expect(posSyncRules.normalizeDeltaLimit(50)).toBe(50);
    expect(posSyncRules.normalizeDeltaLimit(9999)).toBe(500);
  });

  it('buildOfflineBatchSale preserves discount, tax, subtotal, serials and clientUuid', () => {
    const built = posSyncRules.buildOfflineBatchSale({
      client_uuid: CLIENT_1,
      subtotal: 15000,
      discount_amount: 500,
      tax_amount: 0,
      total_amount: 14500,
      payment_method: 'cash',
      items: [{ product_id: PROD_1, quantity: 1, price: 15000, serials: [{ imei: '356938035643809' }] }],
      customer_info: { name: 'Rahim', phone: '01711000001' },
    }, { forceChannel: 'pos' });

    expect(built.clientUuid).toBe(CLIENT_1);
    expect(built.subtotal).toBe(15000);
    expect(built.discountAmount).toBe(500);
    expect(built.taxAmount).toBe(0);
    expect(built.totalAmount).toBe(14500);
    expect(built.items[0].serials).toEqual([{ imei: '356938035643809' }]);
    expect(built.channel).toBe('pos');
  });
});

describe('PosSyncModel', () => {
  it('pullDelta returns server cursor, products (with warranty/serial/expiry fields), and customers', async () => {
    jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({ rows: [{ server_time: '2026-11-28T12:00:00.000Z' }] })
      .mockResolvedValueOnce({
        rows: [{
          product_uuid: PROD_1,
          name: 'Test Phone X1',
          sku: 'PH-X1',
          barcode: '8901234567890',
          selling_price: '15000.00',
          cost_price: '12000.00',
          tax_percentage: '0.00',
          track_inventory: true,
          is_active: true,
          has_warranty: true,
          warranty_period: 12,
          requires_serial: true,
          batch_number: null,
          expiry_date: null,
          stock_quantity: '5',
          updated_at: '2026-11-28T11:30:00.000Z',
        }],
      })
      .mockResolvedValueOnce({
        rows: [{
          customer_uuid: 'e1111111-1111-4111-8111-111111111111',
          customer_code: 'CUS-0001',
          name: 'Rahim',
          phone: '01711000001',
          credit_limit: '5000.00',
          is_active: true,
          updated_at: '2026-11-28T11:00:00.000Z',
        }],
      });

    const res = await PosSyncModel.pullDelta(SCOPE_A, { since: '2026-11-28T00:00:00.000Z', limit: 100 });
    expect(res.server_time).toBe('2026-11-28T12:00:00.000Z');
    expect(res.cursor).toBe('2026-11-28T12:00:00.000Z');
    expect(res.products).toHaveLength(1);
    expect(res.products[0].requires_serial).toBe(true);
    expect(res.products[0].selling_price).toBe(15000);
    expect(res.products[0].stock_quantity).toBe(5);
    expect(res.customers).toHaveLength(1);
    expect(res.customers[0].credit_limit).toBe(5000);
  });

  it('getSyncStatus returns business summary, counts, and open shift info', async () => {
    jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({ rows: [{ business_uuid: BIZ_A, name: 'Test Mobile Shop', name_bn: 'টেস্ট মোবাইল শপ', server_time: '2026-11-28T12:00:00.000Z' }] })
      .mockResolvedValueOnce({ rows: [{ product_count: 12 }] })
      .mockResolvedValueOnce({ rows: [{ customer_count: 4 }] })
      .mockResolvedValueOnce({ rows: [{ session_uuid: 'f1111111-1111-4111-8111-111111111111', session_number: 'SHF-202611-0001', status: 'open' }] });

    const st = await PosSyncModel.getSyncStatus(SCOPE_A, USER_A);
    expect(st.business_uuid).toBe(BIZ_A);
    expect(st.product_count).toBe(12);
    expect(st.customer_count).toBe(4);
    expect(st.active_session.session_number).toBe('SHF-202611-0001');
  });
});

describe('POS Sync HTTP routes & hardened offline batch sync', () => {
  function stubAuthAndPlan() {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'dokandar', features: ['pos', 'sales'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
  }

  it('GET /api/v1/pos/sync/delta and /status return 200', async () => {
    stubAuthAndPlan();
    jest.spyOn(PosSyncModel, 'pullDelta').mockResolvedValue({
      server_time: '2026-11-28T12:00:00.000Z',
      cursor: '2026-11-28T12:00:00.000Z',
      has_more: false,
      products: [],
      customers: [],
    });
    jest.spyOn(PosSyncModel, 'getSyncStatus').mockResolvedValue({
      business_uuid: BIZ_A,
      name: 'Test Mobile Shop',
      server_time: '2026-11-28T12:00:00.000Z',
      product_count: 3,
      customer_count: 1,
      active_session: null,
    });

    const app = createApp();
    const deltaRes = await request(app)
      .get('/api/v1/pos/sync/delta?since=2026-11-28T00:00:00.000Z')
      .set(bearer(USER_A, 'grameen_business_tenant'));
    expect(deltaRes.status).toBe(200);
    expect(deltaRes.body.data.cursor).toBe('2026-11-28T12:00:00.000Z');

    const statusRes = await request(app)
      .get('/api/v1/pos/sync/status')
      .set(bearer(USER_A, 'grameen_business_tenant'));
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.product_count).toBe(3);
  });

  it('POST /api/v1/pos/sync/offline-sales echoes client_uuid and passes discount/tax/serials to SaleModel', async () => {
    stubAuthAndPlan();
    const spy = jest.spyOn(SaleModel, 'createOrder')
      .mockResolvedValueOnce({
        order_uuid: ORD_1,
        order_number: 'POS-261128-10001',
        duplicate: false,
      })
      .mockRejectedValueOnce(Object.assign(new Error('সিরিয়াল নম্বর প্রয়োজন'), { statusCode: 400 }));

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/pos/sync/offline-sales')
      .set(bearer(USER_A, 'grameen_business_tenant'))
      .send({
        sales: [
          {
            client_uuid: CLIENT_1,
            subtotal: 1000,
            discount_amount: 50,
            tax_amount: 0,
            total_amount: 950,
            payment_method: 'cash',
            items: [{ product_id: PROD_1, quantity: 1, price: 1000, serials: [{ serial_number: 'SN-1' }] }],
          },
          {
            client_uuid: CLIENT_2,
            total_amount: 500,
            payment_method: 'cash',
            items: [{ product_id: PROD_1, quantity: 1, price: 500 }],
          },
        ],
      });

    expect(res.status).toBe(207);
    expect(res.body.created).toBe(1);
    expect(res.body.failed).toBe(1);
    expect(res.body.results[0]).toMatchObject({
      success: true,
      client_uuid: CLIENT_1,
      order_uuid: ORD_1,
      order_number: 'POS-261128-10001',
    });
    expect(res.body.results[1]).toMatchObject({
      success: false,
      client_uuid: CLIENT_2,
      error: 'সিরিয়াল নম্বর প্রয়োজন',
    });
    expect(spy.mock.calls[0][0].discountAmount).toBe(50);
    expect(spy.mock.calls[0][0].subtotal).toBe(1000);
    expect(spy.mock.calls[0][0].items[0].serials).toEqual([{ serial_number: 'SN-1' }]);
  });
});

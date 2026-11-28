jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const MemberModel = require('../src/models/MemberModel');
const SafeQuery = require('../src/utils/safeQuery');
const StockLedger = require('../src/inventory/stockLedger');
const DataService = require('../src/data/dataService');
const { bearer, TENANT_A, USER_A, USER_B } = require('./helpers/auth');
const BUSINESS_A = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const owner = () => bearer(USER_A, 'grameen_business_tenant');
const staff = () => bearer(USER_B, 'customer');

let app;

beforeEach(() => {
  app = createApp();
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockImplementation(async (id) =>
    (id === USER_A ? TENANT_A : null));
  jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BUSINESS_A);
  jest.spyOn(MemberModel, 'findActiveByUser').mockImplementation(async (id) =>
    (id === USER_B ? { member_uuid: 'mem-1', tenant_uuid: TENANT_A, business_uuid: BUSINESS_A, role: 'cashier', status: 'active' } : null));
  jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({
    code: 'byabshayi',
    name: 'ব্যবসায়ী',
    subscription_amount: '1199.00',
    features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting'],
    limits: { products: 500, users: 10 },
  });
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
});

afterEach(() => jest.restoreAllMocks());

describe('Data import/export security & auth', () => {
  it('requires authentication on import and export endpoints', async () => {
    expect((await request(app).post('/api/v1/data/import/products').send({})).status).toBe(401);
    expect((await request(app).post('/api/v1/data/import/customers').send({})).status).toBe(401);
    expect((await request(app).post('/api/v1/data/import/opening-stock').send({})).status).toBe(401);
    expect((await request(app).get('/api/v1/data/export')).status).toBe(401);
  });

  it('forbids staff from full backup export (owner-only)', async () => {
    const res = await request(app).get('/api/v1/data/export?format=json').set(staff());
    expect(res.status).toBe(403);
  });
});

describe('POST /api/v1/data/import/products', () => {
  it('supports dryRun preview from CSV text without persisting rows', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    const res = await request(app)
      .post('/api/v1/data/import/products')
      .set(owner())
      .send({
        dryRun: true,
        csvText: 'name,sku,selling_price,cost_price\nRice 5kg,RICE-5,350,310\nBad Row,BAD-1,-10,5\n',
      });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      dryRun: true,
      validCount: 1,
      errorCount: 1,
    });
    expect(res.body.data.errors[0].row).toBe(3);
  });

  it('accepts multipart .csv upload and commits valid products via DataService', async () => {
    const spy = jest.spyOn(DataService, 'importProducts').mockResolvedValue({
      dryRun: false,
      imported: 1,
      skipped: 0,
      errors: [],
      totalRows: 1,
    });

    const csvBuffer = Buffer.from('name,sku,selling_price\nSoybean Oil,OIL-1,185\n', 'utf8');
    const res = await request(app)
      .post('/api/v1/data/import/products')
      .set(owner())
      .attach('file', csvBuffer, 'products.csv');

    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(
      { tenantUuid: TENANT_A, businessUuid: BUSINESS_A },
      expect.arrayContaining([expect.objectContaining({ name: 'Soybean Oil', sku: 'OIL-1', selling_price: '185' })]),
      expect.objectContaining({ dryRun: false, userId: USER_A }),
    );
    expect(res.body.data.imported).toBe(1);
  });

  it('enforces plan products limit when batch exceeds allowed max products', async () => {
    PlanModel.getForTenant.mockResolvedValue({
      code: 'vendor_free',
      subscription_amount: '0',
      features: ['marketplace'],
      limits: { products: 10 },
    });
    const spy = jest.spyOn(DataService, 'importProducts').mockRejectedValue(
      Object.assign(new Error('আপনার প্ল্যানের পণ্য সীমা অতিক্রম করবে'), { statusCode: 403, code: 'PLAN_LIMIT_REACHED' }),
    );

    const res = await request(app)
      .post('/api/v1/data/import/products')
      .set(owner())
      .send({ csvText: 'name,sku,selling_price\nItem 1,IT-1,50\n' });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PLAN_LIMIT_REACHED');
    expect(spy).toHaveBeenCalled();
  });
});

describe('POST /api/v1/data/import/customers & opening-stock', () => {
  it('imports customers scoped to active business', async () => {
    const spy = jest.spyOn(DataService, 'importCustomers').mockResolvedValue({
      dryRun: false,
      imported: 2,
      skipped: 1,
      errors: [{ row: 4, message: 'ফোন নম্বর আগেই আছে' }],
      totalRows: 3,
    });

    const res = await request(app)
      .post('/api/v1/data/import/customers')
      .set(owner())
      .send({
        csvText: 'name,phone,opening_due\nKarim,01711000001,200\nRahim,01711000002,0\n',
      });

    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(
      { tenantUuid: TENANT_A, businessUuid: BUSINESS_A },
      expect.any(Array),
      expect.objectContaining({ dryRun: false }),
    );
    expect(res.body.data).toMatchObject({ imported: 2, skipped: 1 });
  });

  it('imports opening stock via StockLedger-backed DataService', async () => {
    const spy = jest.spyOn(DataService, 'importOpeningStock').mockResolvedValue({
      dryRun: false,
      imported: 1,
      skipped: 0,
      errors: [],
      totalRows: 1,
    });

    const res = await request(app)
      .post('/api/v1/data/import/opening-stock')
      .set(owner())
      .send({
        csvText: 'sku,quantity,warehouse_code\nRICE-5,40,WH-001\n',
      });

    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(
      { tenantUuid: TENANT_A, businessUuid: BUSINESS_A },
      expect.arrayContaining([expect.objectContaining({ sku: 'RICE-5', quantity: '40', warehouse_code: 'WH-001' })]),
      expect.objectContaining({ dryRun: false, userId: USER_A }),
    );
  });
});

describe('GET /api/v1/data/export', () => {
  it('returns downloadable JSON backup for owner', async () => {
    jest.spyOn(DataService, 'exportBusinessData').mockResolvedValue({
      exportedAt: '2026-11-25T18:00:00Z',
      business: { business_uuid: BUSINESS_A, business_name: 'Test Shop' },
      products: [{ product_uuid: 'p-1', name: 'Rice' }],
      customers: [],
      suppliers: [],
      warehouses: [],
      stock: [],
      orders: [],
      expenses: [],
      accounts: [],
    });

    const res = await request(app).get('/api/v1/data/export?format=json').set(owner());
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/attachment;/);
    expect(res.body.data.products).toHaveLength(1);
  });

  it('returns UTF-8 BOM CSV for allowed entity and rejects unknown entity', async () => {
    jest.spyOn(DataService, 'exportEntityCsv').mockResolvedValue('\uFEFFনাম,এসকেইউ\r\nRice,R1');

    const res = await request(app).get('/api/v1/data/export?format=csv&entity=products').set(owner());
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.text.startsWith('\uFEFF')).toBe(true);

    const bad = await request(app).get('/api/v1/data/export?format=csv&entity=secret_table').set(owner());
    expect(bad.status).toBe(400);
  });
});

describe('DataService.importOpeningStock uses StockLedger.applyDelta', () => {
  it('writes opening stock deltas only via StockLedger inside SafeQuery.transaction', async () => {
    jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({ rows: [{ product_uuid: '11111111-1111-4111-8111-111111111111', sku: 'rice-5' }] })
      .mockResolvedValueOnce({ rows: [{ warehouse_uuid: '22222222-2222-4222-8222-222222222222', code: 'wh-001', is_primary: true }] });
    const txClient = { query: jest.fn() };
    jest.spyOn(SafeQuery, 'transaction').mockImplementation(async (cb) => cb(txClient));
    const ledgerSpy = jest.spyOn(StockLedger, 'applyDelta').mockResolvedValue({ delta: 25, balance: 25 });

    const res = await DataService.importOpeningStock(
      { tenantUuid: TENANT_A, businessUuid: BUSINESS_A },
      [
        { _rowNumber: 2, sku: 'RICE-5', quantity: '25', warehouse_code: 'WH-001' },
        { _rowNumber: 3, sku: 'MISSING', quantity: '10', warehouse_code: 'WH-001' },
      ],
      { dryRun: false, userId: USER_A },
    );

    expect(ledgerSpy).toHaveBeenCalledTimes(1);
    expect(ledgerSpy).toHaveBeenCalledWith(txClient, expect.objectContaining({
      tenantUuid: TENANT_A,
      businessUuid: BUSINESS_A,
      productUuid: '11111111-1111-4111-8111-111111111111',
      warehouseUuid: '22222222-2222-4222-8222-222222222222',
      delta: 25,
      type: 'opening',
      userId: USER_A,
    }));
    expect(res).toMatchObject({ dryRun: false, imported: 1, skipped: 1 });
    expect(res.errors[0].row).toBe(3);
  });
});

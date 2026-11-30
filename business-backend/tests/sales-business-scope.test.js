/**
 * Phase 1 Task 7: sales, returns, warranty, POS products and the dashboard per business.
 * An id of business A used while business B is active is refused like another tenant's id.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const SaleModel = require('../src/models/SaleModel');
const ReturnModel = require('../src/models/ReturnModel');
const WarrantyModel = require('../src/models/WarrantyModel');
const ReportModel = require('../src/models/ReportModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const Bookkeeper = require('../src/finance/bookkeeper');
const BusinessScope = require('../src/utils/businessScope');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const U = USER_A;
const BIZ_A = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BIZ_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const SB = { tenantUuid: T, businessUuid: BIZ_B };
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const ORDER = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const RET = '99999999-0000-4000-8000-000000000009';
const ITEMS = [{ productId: P1, quantity: 2, unitPrice: 50 }];

const productRule = (known) => [/FROM catalog\.products WHERE tenant_uuid = \$1 AND business_uuid = \$3 AND product_uuid = ANY\(\$2\)/,
  (p) => p[1].filter((id) => known.includes(id)).map((id) => ({ product_uuid: id, has_warranty: false, warranty_period: null, warranty_type: null, requires_serial: false }))];

function saleDb({ known = [P1], warehouseOk = true } = {}) {
  const client = fakeClient([
    productRule(known),
    [/^SELECT warehouse_uuid FROM inventory\.warehouses/, [{ warehouse_uuid: W }]],
    [/^SELECT 1 FROM inventory\.warehouses/, warehouseOk ? [{}] : []],
    [/^INSERT INTO sales\.orders/, [{ order_uuid: ORDER, order_number: 'POS-1', business_uuid: BIZ_B, total_amount: '100', paid_amount: '100', due_amount: '0', status: 'completed' }]],
    [/^UPDATE inventory\.stock/, [{ quantity: '5' }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}

let bookSpies;
beforeEach(() => {
  pool.connect.mockReset();
  pool.query.mockReset();
  pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
  bookSpies = [
    jest.spyOn(Bookkeeper, 'recordSale').mockResolvedValue(null),
    jest.spyOn(Bookkeeper, 'recordSaleRefund').mockResolvedValue(null),
  ];
});
afterEach(() => bookSpies.forEach((s) => s.mockRestore()));

const sqls = () => pool.query.mock.calls.map(([sql, params]) => ({ sql: String(sql), params }));

describe('every sales-side method refuses a call without a business', () => {
  const bare = [
    ['SaleModel.createOrder', () => SaleModel.createOrder({ tenantUuid: T, items: ITEMS })],
    ['SaleModel.listOrders', () => SaleModel.listOrders({ tenantUuid: T })],
    ['SaleModel.getOrderByUuid', () => SaleModel.getOrderByUuid(T, ORDER)],
    ['SaleModel.updateOrderStatus', () => SaleModel.updateOrderStatus(T, ORDER, 'completed')],
    ['SaleModel.deductInventoryForOrder', () => SaleModel.deductInventoryForOrder(T, ORDER)],
    ['SaleModel.getPosProductsWithStock', () => SaleModel.getPosProductsWithStock({ tenantUuid: T })],
    ['SaleModel.getPosProductByBarcode', () => SaleModel.getPosProductByBarcode(T, '123')],
    ['SaleModel.getStockLevels', () => SaleModel.getStockLevels(T, [])],
    ['SaleModel.checkStock', () => SaleModel.checkStock(T, P1, 1)],
    ['SaleModel.applyInventoryChange', () => SaleModel.applyInventoryChange({ tenantUuid: T, productUuid: P1, change: { delta: 1 } })],
    ['SaleModel.getSalesReport', () => SaleModel.getSalesReport({ tenantUuid: T })],
    ['SaleModel.getInventoryMovementReport', () => SaleModel.getInventoryMovementReport({ tenantUuid: T })],
    ['ReturnModel.create', () => ReturnModel.create({ tenantUuid: T, orderUuid: ORDER, items: [] })],
    ['ReturnModel.approve', () => ReturnModel.approve({ tenantUuid: T, returnUuid: RET })],
    ['ReturnModel.reject', () => ReturnModel.reject({ tenantUuid: T, returnUuid: RET })],
    ['ReturnModel.list', () => ReturnModel.list({ tenantUuid: T })],
    ['WarrantyModel.lookup', () => WarrantyModel.lookup(T, 'x')],
    ['WarrantyModel.list', () => WarrantyModel.list(T, {})],
    ['WarrantyModel.get', () => WarrantyModel.get(T, RET)],
    ['WarrantyModel.createClaim', () => WarrantyModel.createClaim(T, RET, { issueDescription: 'x' })],
    ['WarrantyModel.listClaims', () => WarrantyModel.listClaims(T, {})],
    ['WarrantyModel.updateClaim', () => WarrantyModel.updateClaim(T, RET, { status: 'approved' })],
    ['ReportModel.getDashboard', () => ReportModel.getDashboard(T)],
  ];
  it.each(bare)('%s rejects with "scope required"', async (_name, call) => {
    await expect(Promise.resolve().then(call)).rejects.toMatchObject({ statusCode: 500, message: 'scope required' });
  });
});

describe('createOrder keeps a sale inside the active business', () => {
  const sell = (extra = {}) => SaleModel.createOrder({ ...SB, userId: U, items: ITEMS, ...extra });

  it('stores the order, warranty-free lines and stock under the business of the scope', async () => {
    const db = saleDb();
    await sell({ deductInventory: true });
    const [insert] = db.find(/^INSERT INTO sales\.orders/);
    expect(insert.params[1]).toBe(BIZ_B);
    const [stock] = db.find(/^INSERT INTO inventory\.stock \(/);
    expect(stock.params[1]).toBe(BIZ_B);
    expect(Bookkeeper.recordSale).toHaveBeenCalledWith(db, SB, expect.any(Object));
  });

  it('looks the default warehouse up by business, with no separate business lookup', async () => {
    const db = saleDb();
    await sell();
    const [wh] = db.find(/^SELECT warehouse_uuid FROM inventory\.warehouses/);
    expect(wh.sql).toMatch(/business_uuid = \$2/);
    expect(wh.params).toEqual([T, BIZ_B]);
    expect(db.find(/FROM business\.businesses/)).toHaveLength(0);
  });

  it('GUARD: a product of business A is refused while B is active, and nothing is written', async () => {
    const db = saleDb({ known: [] });
    await expect(sell()).rejects.toMatchObject({ statusCode: 400 });
    const [lookup] = db.find(/FROM catalog\.products/);
    expect(lookup.params).toEqual([T, [P1], BIZ_B]);
    expect(db.find(/^INSERT INTO sales\.orders/)).toHaveLength(0);
    expect(db.sqls()).toContain('ROLLBACK');
  });

  it('GUARD: a warehouse of business A is refused with its own message', async () => {
    const db = saleDb({ warehouseOk: false });
    await expect(sell({ warehouseUuid: W })).rejects.toMatchObject({ statusCode: 400, message: 'এই গুদাম এই ব্যবসার নয়' });
    expect(db.find(/^INSERT INTO sales\.orders/)).toHaveLength(0);
  });

  it('a warehouse of this business is accepted', async () => {
    const db = saleDb();
    await sell({ warehouseUuid: W });
    expect(db.find(/^SELECT 1 FROM inventory\.warehouses/)[0].params).toEqual([T, BIZ_B, W]);
    expect(db.find(/^INSERT INTO sales\.orders/)).toHaveLength(1);
  });
});

describe('reads and writes of sales are filtered by business', () => {
  it.each([
    ['listOrders', () => SaleModel.listOrders(SB)],
    ['getOrderByUuid', () => SaleModel.getOrderByUuid(SB, ORDER)],
    ['updateOrderStatus', () => SaleModel.updateOrderStatus(SB, ORDER, 'completed')],
    ['getPosProductsWithStock', () => SaleModel.getPosProductsWithStock(SB)],
    ['getPosProductByBarcode', () => SaleModel.getPosProductByBarcode(SB, '8901')],
    ['getStockLevels', () => SaleModel.getStockLevels(SB, [])],
    ['getSalesReport', () => SaleModel.getSalesReport(SB)],
    ['getInventoryMovementReport', () => SaleModel.getInventoryMovementReport(SB)],
  ])('%s filters by tenant AND business', async (_name, call) => {
    await call();
    const [first] = sqls();
    expect(first.sql).toMatch(/business_uuid\s*=\s*\$\d/);
    expect(first.params).toEqual(expect.arrayContaining([T, BIZ_B]));
  });

  it('POS products count stock of the business only', async () => {
    await SaleModel.getPosProductsWithStock(SB);
    expect(sqls()[0].sql).toMatch(/s\.business_uuid = p\.business_uuid/);
  });

  it('an order of business A is not found while B is active', async () => {
    expect(await SaleModel.getOrderByUuid(SB, ORDER)).toBeNull();
    expect(await SaleModel.updateOrderStatus(SB, ORDER, 'completed')).toBeNull();
  });

  it('stock sync refuses a warehouse of another business inside its transaction', async () => {
    const db = fakeClient([[/^SELECT 1 FROM inventory\.warehouses/, []]]);
    pool.connect.mockResolvedValue(db);
    await expect(SaleModel.applyInventoryChange({ ...SB, productUuid: P1, warehouseUuid: W, change: { delta: 1 } }))
      .rejects.toMatchObject({ statusCode: 400, message: 'এই গুদাম এই ব্যবসার নয়' });
    expect(db.sqls()).toContain('ROLLBACK');
  });
});

describe('returns per business', () => {
  const lookups = (db) => db.find(/FROM sales\.orders/);

  it('a return for a sale of business A is 404 while B is active', async () => {
    const db = fakeClient([[/FROM sales\.orders/, []]]);
    pool.connect.mockResolvedValue(db);
    await expect(ReturnModel.create({ ...SB, orderUuid: ORDER, items: [{ product_uuid: P1, quantity: 1 }] })).rejects.toMatchObject({ statusCode: 404 });
    expect(lookups(db)[0].sql).toMatch(/business_uuid = \$3/);
    expect(lookups(db)[0].params).toEqual([T, ORDER, BIZ_B]);
  });

  it('the return is stored under the business and the list filters by it', async () => {
    const db = fakeClient([
      [/FROM sales\.orders/, [{ order_uuid: ORDER, business_uuid: BIZ_B, warehouse_uuid: W, status: 'completed' }]],
      [/FROM sales\.order_items/, [{ id: 1, product_uuid: P1, quantity: '2', unit_price: '50' }]],
      [/FROM sales\.return_items ri/, []],
      [/^INSERT INTO sales\.returns/, [{ return_uuid: RET, return_number: 'RET-1', status: 'pending', total_amount: '50' }]],
    ]);
    pool.connect.mockResolvedValue(db);
    await ReturnModel.create({ ...SB, orderUuid: ORDER, items: [{ product_uuid: P1, quantity: 1 }] });
    const [insert] = db.find(/^INSERT INTO sales\.returns/);
    expect(insert.sql).toMatch(/business_uuid\s*\)/);
    expect(insert.params[insert.params.length - 1]).toBe(BIZ_B);

    await ReturnModel.list(SB);
    const [list] = sqls();
    expect(list.sql).toMatch(/r\.business_uuid = \$4/);
    expect(list.params).toEqual([T, 50, 0, BIZ_B]);
  });

  it('approve and reject lock the return by business (a return of A is 404 for B)', async () => {
    const db = fakeClient([[/FROM sales\.returns r WHERE/, []]]);
    pool.connect.mockResolvedValue(db);
    await expect(ReturnModel.approve({ ...SB, returnUuid: RET })).rejects.toMatchObject({ statusCode: 404 });
    await expect(ReturnModel.reject({ ...SB, returnUuid: RET })).rejects.toMatchObject({ statusCode: 404 });
    for (const l of db.find(/FROM sales\.returns r WHERE/)) {
      expect(l.sql).toMatch(/r\.business_uuid = \$3/);
      expect(l.params).toEqual([T, RET, BIZ_B]);
    }
  });

  it('approving puts stock back in the scope business and books with the scope', async () => {
    const db = fakeClient([
      [/FROM sales\.returns r WHERE/, [{ return_uuid: RET, order_uuid: ORDER, warehouse_uuid: W, status: 'pending' }]],
      [/FROM sales\.return_items WHERE/, [{ product_uuid: P1, quantity: '1', condition: 'good' }]],
      [/^UPDATE inventory\.stock/, [{ quantity: '5' }]],
      [/^UPDATE sales\.returns/, [{ return_uuid: RET, status: 'approved' }]],
    ]);
    pool.connect.mockResolvedValue(db);
    await ReturnModel.approve({ ...SB, returnUuid: RET, userId: U });
    expect(db.find(/^INSERT INTO inventory\.stock \(/)[0].params[1]).toBe(BIZ_B);
    expect(Bookkeeper.recordSaleRefund).toHaveBeenCalledWith(db, SB, expect.any(Object));
  });
});

describe('warranty per business', () => {
  it('lookup stays tenant-wide: an IMEI, serial, phone or invoice finds a unit sold by any business', async () => {
    await WarrantyModel.lookup(SB, '359999000044401');
    const [q] = sqls();
    expect(q.sql).toMatch(/w\.tenant_uuid = \$1/);
    expect(q.sql).not.toMatch(/business_uuid/);
    expect(q.params[0]).toBe(T);
  });

  it.each([
    ['list', () => WarrantyModel.list(SB, {}), /w\.business_uuid = \$2/],
    ['get', () => WarrantyModel.get(SB, RET), /w\.business_uuid = \$3/],
    ['listClaims', () => WarrantyModel.listClaims(SB, {}), /c\.business_uuid = \$2/],
  ])('%s is filtered by business', async (_name, call, pattern) => {
    await Promise.resolve(call()).catch(() => {});
    const hit = sqls().find((c) => pattern.test(c.sql));
    expect(hit).toBeTruthy();
    expect(hit.params).toContain(BIZ_B);
  });

  it('a warranty of business A is 404 for claims while B is active', async () => {
    await expect(WarrantyModel.createClaim(SB, RET, { issueDescription: 'broken' })).rejects.toMatchObject({ statusCode: 404 });
    await expect(WarrantyModel.updateClaim(SB, RET, { status: 'approved' })).rejects.toMatchObject({ statusCode: 404 });
    const claimLookup = sqls().find((c) => /FROM warranty\.claims WHERE/.test(c.sql));
    expect(claimLookup.sql).toMatch(/business_uuid = \$3/);
    expect(claimLookup.params).toEqual([T, RET, BIZ_B]);
  });

  it('a new claim is stored under the business', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ warranty_uuid: RET, product_uuid: P1, sale_date: '2026-11-01', expiry_date: '2027-11-01', status: 'active' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ claim_uuid: 'c-1' }], rowCount: 1 });
    await WarrantyModel.createClaim(SB, RET, { issueDescription: 'broken' }, '2026-11-21');
    const insert = sqls().find((c) => /^\s*INSERT INTO warranty\.claims/.test(c.sql));
    expect(insert.sql).toMatch(/business_uuid\)/);
    expect(insert.params[insert.params.length - 1]).toBe(BIZ_B);
  });

  it('a sale writes the warranty under the business', async () => {
    const db = fakeClient([
      [/FROM catalog\.products WHERE tenant_uuid = \$1 AND business_uuid = \$3/, [{ product_uuid: P1, has_warranty: true, warranty_period: 12, warranty_type: 'company', requires_serial: false }]],
      [/^SELECT warehouse_uuid FROM inventory\.warehouses/, [{ warehouse_uuid: W }]],
      [/^INSERT INTO sales\.orders/, [{ order_uuid: ORDER, order_number: 'POS-1', business_uuid: BIZ_B, total_amount: '100' }]],
      [/^INSERT INTO sales\.order_items/, [{ id: 1 }]],
      [/^INSERT INTO warranty\.warranties/, [{ warranty_uuid: 'w-1', warranty_number: 'WAR-1', expiry_date: '2027-11-21' }]],
    ]);
    pool.connect.mockResolvedValue(db);
    await SaleModel.createOrder({ ...SB, userId: U, items: [{ productId: P1, quantity: 1, unitPrice: 100 }] });
    const [w] = db.find(/^INSERT INTO warranty\.warranties/);
    expect(w.sql).toMatch(/created_by_uuid, business_uuid\)/);
    expect(w.params[w.params.length - 1]).toBe(BIZ_B);
  });
});

describe('dashboard per business', () => {
  beforeEach(() => pool.query.mockResolvedValue({ rows: [{}], rowCount: 1 }));

  it('every dashboard query filters by business', async () => {
    await ReportModel.getDashboard(SB);
    const calls = sqls();
    expect(calls).toHaveLength(4);
    for (const c of calls) {
      expect(c.sql).toMatch(/business_uuid\s*=\s*\$\d/);
      expect(c.params).toContain(BIZ_B);
    }
  });

  it("the halkhata figure comes from the business's dues ledger, not the old view", async () => {
    await ReportModel.getDashboard(SB);
    const due = sqls().find((c) => /halkhata_due/.test(c.sql));
    expect(due.sql).not.toMatch(/api_halkhata_customer_balances/);
    expect(due.sql).toMatch(/FROM sales\.tenant_customers tc/);
    expect(due.sql).toMatch(/tc\.opening_due/);
    expect(due.params).toEqual([T, BIZ_B]);
  });

  it('stock is counted for the business only', async () => {
    await ReportModel.getDashboard(SB);
    const stock = sqls().find((c) => /low_stock_items/.test(c.sql));
    expect(stock.sql).toMatch(/s\.business_uuid = p\.business_uuid/);
  });
});

describe('controllers: the business comes from the request, never from the sale body', () => {
  const owner = () => bearer(USER_A, 'grameen_business_tenant');
  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_B);
    jest.spyOn(SaleModel, 'createOrder').mockResolvedValue({ order_uuid: ORDER, order_number: 'POS-1', total_amount: '100', paid_amount: '100', due_amount: '0', items: [] });
    jest.spyOn(SaleModel, 'listOrders').mockResolvedValue([]);
    jest.spyOn(SaleModel, 'getPosProductsWithStock').mockResolvedValue([]);
    jest.spyOn(ReportModel, 'getDashboard').mockResolvedValue({});
  });
  afterEach(() => jest.restoreAllMocks());

  it('a POS sale for business B is written for B even when the body names business A', async () => {
    const res = await request(createApp()).post('/api/v1/sales/pos').set(owner()).set('X-Business-Id', BIZ_B)
      .send({ business_uuid: BIZ_A, items: [{ product_uuid: P1, quantity: 1, unit_price: 100 }] });
    expect(res.status).toBe(201);
    expect(SaleModel.createOrder).toHaveBeenCalledWith(expect.objectContaining({ tenantUuid: TENANT_A, businessUuid: BIZ_B }));
    expect(BusinessScope.resolveBusiness).toHaveBeenCalledWith(TENANT_A, BIZ_B);
  });

  it('a batch of offline sales is written for the request business, whatever each sale carries', async () => {
    await request(createApp()).post('/api/v1/sales/pos/batch').set(owner()).set('X-Business-Id', BIZ_B)
      .send({ sales: [{ business_uuid: BIZ_A, items: [{ product_uuid: P1, quantity: 1, unit_price: 100 }] }] });
    expect(SaleModel.createOrder).toHaveBeenCalledWith(expect.objectContaining({ businessUuid: BIZ_B }));
  });

  it('old clients without the header still work on the primary business', async () => {
    await request(createApp()).get('/api/v1/sales').set(owner());
    expect(BusinessScope.resolveBusiness).toHaveBeenCalledWith(TENANT_A, null);
    expect(SaleModel.listOrders).toHaveBeenCalledWith(expect.objectContaining({ tenantUuid: TENANT_A, businessUuid: BIZ_B }));
  });

  it('POS products and the dashboard use the scope', async () => {
    const app = createApp();
    await request(app).get('/api/v1/pos/products').set(owner()).set('X-Business-Id', BIZ_B);
    await request(app).get('/api/v1/reports/dashboard').set(owner()).set('X-Business-Id', BIZ_B);
    expect(SaleModel.getPosProductsWithStock).toHaveBeenCalledWith(expect.objectContaining({ businessUuid: BIZ_B }));
    expect(ReportModel.getDashboard).toHaveBeenCalledWith(SB, expect.any(Object));
  });

  it("a business that is not the tenant's answers 403 and no sale is written", async () => {
    BusinessScope.resolveBusiness.mockRejectedValue(Object.assign(new Error('এই ব্যবসায় আপনার প্রবেশাধিকার নেই'), { statusCode: 403 }));
    const res = await request(createApp()).post('/api/v1/sales/pos').set(owner()).set('X-Business-Id', BIZ_A)
      .send({ items: [{ product_uuid: P1, quantity: 1, unit_price: 100 }] });
    expect(res.status).toBe(403);
    expect(SaleModel.createOrder).not.toHaveBeenCalled();
  });
});

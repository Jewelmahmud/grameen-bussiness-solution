/**
 * Phase 1 Task 6: purchasing per business. A tenant with two businesses keeps separate suppliers,
 * purchase orders, returns and payments; an id of business A used while business B is active is
 * refused exactly like another tenant's id.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const { FULL_PLAN } = require('./helpers/plans');
const PurchasingModel = require('../src/models/PurchasingModel');
const Bookkeeper = require('../src/finance/bookkeeper');
const { fakeClient } = require('./helpers/fakeClient');
const { TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const U = USER_A;
const BIZ_A = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BIZ_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const SB = { tenantUuid: T, businessUuid: BIZ_B };
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SUP = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const PO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const RET = '99999999-0000-4000-8000-000000000009';
const PM = '77777777-0000-4000-8000-000000000001';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';

const PO_ROW = { po_uuid: PO, po_number: 'PO-202611-0001', warehouse_uuid: W, supplier_uuid: SUP, status: 'approved', total_amount: '1000.00', paid_amount: '0.00' };
const line = (ordered, received) => ({ id: 1, product_uuid: P1, variant_uuid: null, quantity: String(ordered), received_quantity: String(received), unit_cost: '100.00' });

/** `warehouseBusiness`: the business the warehouse belongs to (null = not this tenant's). */
function db({ warehouseBusiness = BIZ_B, supplierOk = true, knownProducts = [P1], poItems = [line(10, 6)] } = {}) {
  const client = fakeClient([
    [/^SELECT \* FROM purchasing\.purchase_orders .* FOR UPDATE/, [PO_ROW]],
    [/^SELECT business_uuid FROM inventory\.warehouses/, warehouseBusiness ? [{ business_uuid: warehouseBusiness }] : []],
    [/^SELECT payment_terms_days FROM purchasing\.suppliers/, supplierOk ? [{}] : []],
    [/^SELECT product_uuid FROM catalog\.products/, (p) => knownProducts.filter((id) => p[1].includes(id)).map((id) => ({ product_uuid: id }))],
    [/^SELECT COUNT\(\*\) AS cnt FROM purchasing\.purchase_orders/, [{ cnt: '2' }]],
    [/^SELECT COUNT\(\*\) AS cnt FROM purchasing\.purchase_returns/, [{ cnt: '0' }]],
    [/^SELECT COUNT\(\*\) AS cnt FROM purchasing\.goods_receipts/, [{ cnt: '0' }]],
    [/^SELECT COUNT\(\*\) AS cnt FROM finance\.payments/, [{ cnt: '4' }]],
    [/^INSERT INTO finance\.payment_methods/, []],
    [/^SELECT payment_method_uuid FROM finance\.payment_methods/, [{ payment_method_uuid: PM }]],
    [/^INSERT INTO finance\.payments/, (p) => [{ payment_uuid: 'pay-1', payment_number: p[1], amount: p[5] }]],
    [/^INSERT INTO purchasing\.purchase_orders/, () => [{ po_uuid: PO, supplier_uuid: SUP }]],
    [/^INSERT INTO purchasing\.purchase_returns/, [{ return_uuid: RET, po_uuid: PO }]],
    [/^SELECT product_uuid, variant_uuid, quantity, received_quantity, unit_cost FROM purchasing\.purchase_order_items/, poItems],
    [/^SELECT id, quantity, received_quantity FROM purchasing\.purchase_order_items/, poItems],
    [/^SELECT quantity, received_quantity FROM purchasing\.purchase_order_items/, [{ quantity: '10', received_quantity: '10' }]],
    [/^SELECT pri\.product_uuid/, []],
    [/^SELECT COALESCE\(SUM\(total_amount\), 0\) AS returned/, [{ returned: '0' }]],
    [/^UPDATE inventory\.stock/, [{ quantity: '25' }]],
    [/^UPDATE purchasing\.purchase_orders SET paid_amount/, (p) => [{ ...PO_ROW, paid_amount: p[2], payment_status: p[3] }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}

let spies;
beforeEach(() => {
  pool.connect.mockReset();
  pool.query.mockReset();
  spies = [
    jest.spyOn(Bookkeeper, 'recordPurchaseReceipt').mockResolvedValue(null),
    jest.spyOn(Bookkeeper, 'recordPurchaseReturn').mockResolvedValue(null),
    jest.spyOn(Bookkeeper, 'recordSupplierPayment').mockResolvedValue(null),
  ];
});
afterEach(() => spies.forEach((s) => s.mockRestore()));

describe('every purchasing method refuses a call without a business', () => {
  const bare = [
    ['listSuppliers', [T, {}]], ['countSuppliers', [T, {}]], ['getSupplier', [T, SUP]],
    ['createSupplier', [T, { name: 'x', phone: '01711111111' }]], ['updateSupplier', [T, SUP, { name: 'y' }]],
    ['deleteSupplier', [T, SUP]], ['listPurchaseOrders', [T, {}]], ['getPurchaseOrder', [T, PO]],
    ['createPurchaseOrder', [T, {}, U]], ['updatePurchaseOrderStatus', [T, PO, 'approved']],
    ['receiveGoods', [T, PO, [], U]], ['payPurchaseOrder', [T, PO, {}, U]], ['listOrderPayments', [T, PO]],
    ['listPurchaseReturns', [T, {}]], ['createPurchaseReturn', [T, {}, U]],
  ];
  it.each(bare)('%s throws "scope required" for a bare tenant or a scope with no business', async (method, args) => {
    await expect(PurchasingModel[method](...args)).rejects.toMatchObject({ statusCode: 500, message: 'scope required' });
    await expect(PurchasingModel[method]({ tenantUuid: T }, ...args.slice(1))).rejects.toMatchObject({ statusCode: 500 });
  });
});

describe('suppliers belong to one business', () => {
  it('list and count filter by tenant AND business', async () => {
    pool.query.mockResolvedValue({ rows: [{ total: '0' }], rowCount: 1 });
    await PurchasingModel.listSuppliers(SB, {});
    await PurchasingModel.countSuppliers(SB, {});
    for (const [sql, params] of pool.query.mock.calls) {
      expect(String(sql)).toMatch(/s\.tenant_uuid = \$1/);
      expect(String(sql)).toMatch(/s\.business_uuid = \$2/);
      expect(params.slice(0, 2)).toEqual([T, BIZ_B]);
    }
  });

  it('get, update and delete are limited to the business (a supplier of A is 404 while B is active)', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await expect(PurchasingModel.getSupplier(SB, SUP)).rejects.toMatchObject({ statusCode: 404 });
    await expect(PurchasingModel.updateSupplier(SB, SUP, { name: 'x' })).rejects.toMatchObject({ statusCode: 404 });
    await expect(PurchasingModel.deleteSupplier(SB, SUP)).rejects.toMatchObject({ statusCode: 404 });
    for (const [sql, params] of pool.query.mock.calls) {
      expect(String(sql)).toMatch(/business_uuid/);
      expect(params).toContain(BIZ_B);
    }
  });

  it('create writes the business of the scope', async () => {
    pool.query.mockResolvedValue({ rows: [{ supplier_uuid: SUP }], rowCount: 1 });
    await PurchasingModel.createSupplier(SB, { name: 'Rahim', phone: '01711111111' });
    const [sql, params] = pool.query.mock.calls[0];
    expect(String(sql)).toMatch(/\(tenant_uuid, business_uuid, name/);
    expect(params.slice(0, 2)).toEqual([T, BIZ_B]);
  });
});

describe('purchase orders and returns are listed per business', () => {
  it('the order list, the order detail, its payments and the return list all filter by business', async () => {
    pool.query.mockResolvedValue({ rows: [{ po_uuid: PO }], rowCount: 1 });
    await PurchasingModel.listPurchaseOrders(SB, {});
    await PurchasingModel.getPurchaseOrder(SB, PO);
    await PurchasingModel.listOrderPayments(SB, PO);
    await PurchasingModel.listPurchaseReturns(SB, {});
    const scoped = pool.query.mock.calls.filter(([sql]) => /\.tenant_uuid\s*=\s*\$1/.test(String(sql)));
    expect(scoped).toHaveLength(4);
    for (const [sql, params] of scoped) {
      expect(String(sql)).toMatch(/business_uuid\s*=\s*\$/);
      expect(params).toContain(BIZ_B);
    }
  });

  it('an order of business A is 404 while B is active', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await expect(PurchasingModel.getPurchaseOrder(SB, PO)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('the return list sends the return date as text (UTC+6 would show the day before)', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await PurchasingModel.listPurchaseReturns(SB, {});
    expect(String(pool.query.mock.calls[0][0])).toMatch(/pr\.return_date::text AS return_date/);
  });
});

describe('createPurchaseOrder keeps to one business', () => {
  const create = (data) => PurchasingModel.createPurchaseOrder(SB, { supplier_uuid: SUP, warehouse_uuid: W, items: [{ product_uuid: P1, quantity: 10, unit_cost: 100 }], ...data }, U);

  it('GUARD: a supplier of business A is refused while B is active', async () => {
    const client = db({ supplierOk: false });
    await expect(create()).rejects.toMatchObject({ statusCode: 400 });
    const [lookup] = client.find(/^SELECT payment_terms_days FROM purchasing\.suppliers/);
    expect(lookup.sql).toMatch(/business_uuid/);
    expect(lookup.params).toEqual([T, SUP, BIZ_B]);
    expect(client.find(/^INSERT INTO purchasing\.purchase_orders/)).toHaveLength(0);
  });

  it('GUARD: a warehouse of business A is refused with its own message', async () => {
    const client = db({ warehouseBusiness: BIZ_A });
    await expect(create()).rejects.toMatchObject({ statusCode: 400, message: 'এই গুদাম এই ব্যবসার নয়' });
    expect(client.find(/^INSERT INTO purchasing\.purchase_orders/)).toHaveLength(0);
  });

  it('GUARD: a warehouse of another tenant is "not found"', async () => {
    db({ warehouseBusiness: null });
    await expect(create()).rejects.toMatchObject({ statusCode: 400, message: 'গুদাম পাওয়া যায়নি' });
  });

  it('GUARD: a product of business A is refused (the product lookup is by business)', async () => {
    const client = db({ knownProducts: [] });
    await expect(create()).rejects.toMatchObject({ statusCode: 400 });
    const [lookup] = client.find(/^SELECT product_uuid FROM catalog\.products/);
    expect(lookup.sql).toMatch(/business_uuid/);
    expect(lookup.params).toContain(BIZ_B);
  });

  it('numbers the order per business: lock key and count both carry the business', async () => {
    const client = db();
    await create();
    const [lock] = client.find(/pg_advisory_xact_lock/);
    expect(lock.params).toEqual([`purchasing.purchase_orders:${T}:${BIZ_B}`]);
    const [count] = client.find(/SELECT COUNT\(\*\) AS cnt FROM purchasing\.purchase_orders/);
    expect(count.sql).toMatch(/business_uuid=\$2/);
    expect(count.params).toEqual([T, BIZ_B]);
    const [insert] = client.find(/^INSERT INTO purchasing\.purchase_orders/);
    expect(insert.params[1]).toMatch(/^PO-\d{6}-0003$/);
  });

  it('stores the order under the business of the scope', async () => {
    const client = db();
    await create();
    const [insert] = client.find(/^INSERT INTO purchasing\.purchase_orders/);
    expect(insert.sql).toMatch(/business_uuid/);
    expect(insert.params).toContain(BIZ_B);
  });

  it('an up-front payment is a payment of this business: method, number and row all per business, booked with the scope', async () => {
    const client = db();
    await create({ paid_amount: 200, payment_method: 'cash' });
    const [method] = client.find(/^INSERT INTO finance\.payment_methods/);
    expect(method.params.slice(0, 2)).toEqual([T, BIZ_B]);
    const [count] = client.find(/SELECT COUNT\(\*\) AS cnt FROM finance\.payments/);
    expect(count.params).toEqual([T, BIZ_B]);
    const [pay] = client.find(/^INSERT INTO finance\.payments/);
    expect(pay.params).toContain(BIZ_B);
    expect(Bookkeeper.recordSupplierPayment).toHaveBeenCalledWith(client, SB, expect.objectContaining({ amount: 200 }));
  });
});

describe('orders of another business cannot be touched', () => {
  it('status, receive, pay and return look the order up by tenant AND business', async () => {
    const client = db();
    await PurchasingModel.updatePurchaseOrderStatus(SB, PO, 'cancelled').catch(() => {});
    await PurchasingModel.receiveGoods(SB, PO, [{ product_uuid: P1, received_quantity: 1 }], U).catch(() => {});
    await PurchasingModel.payPurchaseOrder(SB, PO, { amount: 10, method: 'cash' }, U).catch(() => {});
    await PurchasingModel.createPurchaseReturn(SB, { po_uuid: PO, items: [{ product_uuid: P1, quantity: 1 }] }, U).catch(() => {});
    const lookups = client.find(/^SELECT \* FROM purchasing\.purchase_orders .* FOR UPDATE/);
    expect(lookups).toHaveLength(4);
    for (const l of lookups) {
      expect(l.sql).toMatch(/business_uuid/);
      expect(l.params).toContain(BIZ_B);
    }
  });

  it('receiving goods puts stock into the scope business and books with the scope', async () => {
    const client = db();
    await PurchasingModel.receiveGoods(SB, PO, [{ product_uuid: P1, received_quantity: 1 }], U);
    expect(client.find(/^INSERT INTO inventory\.stock \(/)[0].params[1]).toBe(BIZ_B);
    expect(Bookkeeper.recordPurchaseReceipt).toHaveBeenCalledWith(client, SB, expect.any(Object));
  });

  it('a return is numbered per business, stored under it and books with the scope', async () => {
    const client = db();
    await PurchasingModel.createPurchaseReturn(SB, { po_uuid: PO, items: [{ product_uuid: P1, quantity: 1 }] }, U);
    const [lock] = client.find(/pg_advisory_xact_lock/);
    expect(lock.params).toEqual([`purchasing.purchase_returns:${T}:${BIZ_B}`]);
    const [count] = client.find(/SELECT COUNT\(\*\) AS cnt FROM purchasing\.purchase_returns/);
    expect(count.params).toEqual([T, BIZ_B]);
    const [insert] = client.find(/^INSERT INTO purchasing\.purchase_returns/);
    expect(insert.params).toContain(BIZ_B);
    expect(Bookkeeper.recordPurchaseReturn).toHaveBeenCalledWith(client, SB, expect.any(Object));
  });

  it('a supplier payment is numbered per business and books with the scope', async () => {
    const client = db();
    await PurchasingModel.payPurchaseOrder(SB, PO, { amount: 10, method: 'cash' }, U);
    const [count] = client.find(/SELECT COUNT\(\*\) AS cnt FROM finance\.payments/);
    expect(count.params).toEqual([T, BIZ_B]);
    expect(Bookkeeper.recordSupplierPayment).toHaveBeenCalledWith(client, SB, expect.any(Object));
  });
});

describe('controller: the business comes from X-Business-Id', () => {
  const request = require('supertest');
  const createApp = require('../src/app');
  const PlanModel = require('../src/models/PlanModel');
  const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
  const TenantSettingsModel = require('../src/models/TenantSettingsModel');
  const BusinessScope = require('../src/utils/businessScope');
  const { bearer } = require('./helpers/auth');

  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_B);
    jest.spyOn(PurchasingModel, 'listSuppliers').mockResolvedValue([]);
    jest.spyOn(PurchasingModel, 'countSuppliers').mockResolvedValue(0);
    jest.spyOn(PurchasingModel, 'listPurchaseOrders').mockResolvedValue([]);
    jest.spyOn(PurchasingModel, 'createPurchaseOrder').mockResolvedValue({ po_uuid: PO });
    jest.spyOn(PurchasingModel, 'listPurchaseReturns').mockResolvedValue([]);
  });
  afterEach(() => jest.restoreAllMocks());
  const owner = () => bearer(USER_A, 'grameen_business_tenant');

  it('passes the business scope to the model, and asks for the header business', async () => {
    const res = await request(createApp()).get('/api/v1/purchasing/purchase-orders').set(owner()).set('X-Business-Id', BIZ_B);
    expect(res.status).toBe(200);
    expect(BusinessScope.resolveBusiness).toHaveBeenCalledWith(TENANT_A, BIZ_B);
    expect(PurchasingModel.listPurchaseOrders).toHaveBeenCalledWith(SB, expect.any(Object));
  });

  it('suppliers, creating an order and the return list use the scope too', async () => {
    const app = createApp();
    await request(app).get('/api/v1/purchasing/suppliers').set(owner()).set('X-Business-Id', BIZ_B);
    await request(app).post('/api/v1/purchasing/purchase-orders').set(owner()).set('X-Business-Id', BIZ_B).send({ supplier_uuid: SUP, warehouse_uuid: W });
    await request(app).get('/api/v1/purchasing/purchase-returns').set(owner()).set('X-Business-Id', BIZ_B);
    expect(PurchasingModel.listSuppliers).toHaveBeenCalledWith(SB, expect.any(Object));
    expect(PurchasingModel.countSuppliers).toHaveBeenCalledWith(SB, expect.any(Object));
    expect(PurchasingModel.createPurchaseOrder).toHaveBeenCalledWith(SB, expect.any(Object), USER_A);
    expect(PurchasingModel.listPurchaseReturns).toHaveBeenCalledWith(SB, expect.any(Object));
  });

  it("a business that is not the tenant's answers 403, and the model is never called", async () => {
    BusinessScope.resolveBusiness.mockRejectedValue(Object.assign(new Error('এই ব্যবসায় আপনার প্রবেশাধিকার নেই'), { statusCode: 403 }));
    const res = await request(createApp()).get('/api/v1/purchasing/purchase-orders').set(owner()).set('X-Business-Id', BIZ_A);
    expect(res.status).toBe(403);
    expect(PurchasingModel.listPurchaseOrders).not.toHaveBeenCalled();
  });
});

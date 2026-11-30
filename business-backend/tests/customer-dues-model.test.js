/**
 * Halkhata slice 1: customers + dues against the real schema's columns (mocked DB).
 * Design: business-frontend/docs/superpowers/specs/2026-11-21-halkhata-dues-design.md
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const SaleModel = require('../src/models/SaleModel');
const CustomerModel = require('../src/models/CustomerModel');
const CustomerDuesModel = require('../src/models/CustomerDuesModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const { todayInDhaka } = require('../src/warranty/warrantyRules');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const BIZ = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0'; // the active business (Phase 1)
const SCOPE = { tenantUuid: T, businessUuid: BIZ };
const BusinessScope = require('../src/utils/businessScope');
beforeEach(() => { jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ); });
const U = USER_A;
const C = '99999999-9999-4999-8999-999999999999';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const PM = '77777777-0000-4000-8000-000000000001';
const ORDER_ROW = { order_uuid: 'o-1', order_number: 'POS-1', total_amount: '100', paid_amount: '0', due_amount: '100', status: 'completed', payment_status: 'unpaid' };
const ITEMS = [{ productId: P1, quantity: 2, unitPrice: 50 }];

const LINK = /^SELECT 1 FROM sales\.tenant_customers .* FOR UPDATE/;
const DUE = /AS due\b/; // the due of a customer, not the due_date column

function saleDb({ linked = true, due = '0', limit = '0' } = {}) {
  const client = fakeClient([
    [LINK, linked ? [{}] : []],
    [DUE, [{ due, credit_limit: limit }]],
    [/FROM catalog\.products WHERE tenant_uuid = \$1 AND business_uuid = \$3 AND product_uuid = ANY\(\$2\)/, (p) => p[1].map((id) => ({ product_uuid: id, has_warranty: false, warranty_period: null, warranty_type: null, requires_serial: false }))],
    [/^SELECT warehouse_uuid FROM inventory\.warehouses/, [{ warehouse_uuid: W }]],
    [/^INSERT INTO sales\.orders/, [ORDER_ROW]],
    [/^SELECT t\.plan_code/, []], // bookkeeper: tenant unknown → books off
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}

beforeEach(() => { pool.connect.mockReset(); pool.query.mockReset(); });

// ── Credit sales ─────────────────────────────────────────────────────────────
describe('SaleModel.createOrder: credit (halkhata) sales', () => {
  const sell = (extra = {}) => SaleModel.createOrder({ tenantUuid: T, businessUuid: BIZ, userId: U, items: ITEMS, paymentMethod: 'halkhata', ...extra });

  it('needs a customer, before touching the database', async () => {
    await expect(sell()).rejects.toMatchObject({ statusCode: 400 });
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it('stores the customer, nothing paid, payment status unpaid', async () => {
    const db = saleDb();
    await sell({ customerId: C });
    const insert = db.find(/^INSERT INTO sales\.orders/)[0];
    expect(insert.sql).toMatch(/customer_uuid/);
    expect(insert.params).toContain(C);
    expect(insert.params[10]).toBe(0); // paid_amount
    expect(insert.params[12]).toBe('unpaid'); // payment_status
  });

  it('locks the customer link of this tenant before reading the due', async () => {
    const db = saleDb();
    await sell({ customerId: C });
    const lock = db.find(LINK)[0];
    expect(lock.params).toEqual([T, BIZ, C]);
    const order = db.sqls();
    expect(order.findIndex((s) => LINK.test(s))).toBeLessThan(order.findIndex((s) => DUE.test(s)));
  });

  it('refuses a customer that is not this shop\'s', async () => {
    saleDb({ linked: false });
    await expect(sell({ customerId: C })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('refuses a sale above the credit limit and stores nothing', async () => {
    const db = saleDb({ due: '950', limit: '1000' });
    await expect(sell({ customerId: C })).rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/সীমা/) });
    expect(db.find(/^INSERT INTO sales\.orders/)).toHaveLength(0);
    expect(db.sqls()).toContain('ROLLBACK');
  });

  it('a cash sale with a known customer also stores the customer, fully paid', async () => {
    const db = saleDb();
    await SaleModel.createOrder({ tenantUuid: T, businessUuid: BIZ, userId: U, items: ITEMS, paymentMethod: 'cash', customerId: C });
    const insert = db.find(/^INSERT INTO sales\.orders/)[0];
    expect(insert.params).toContain(C);
    expect(insert.params[10]).toBe(100);
    expect(db.find(DUE)).toHaveLength(0); // no limit check for a paid sale
  });

  it('a cash sale without a customer stores NULL', async () => {
    const db = saleDb();
    await SaleModel.createOrder({ tenantUuid: T, businessUuid: BIZ, userId: U, items: ITEMS, paymentMethod: 'cash' });
    const insert = db.find(/^INSERT INTO sales\.orders/)[0];
    expect(insert.params[18]).toBeNull(); // customer_uuid
  });
});

// ── Customers on the real columns ────────────────────────────────────────────
describe('CustomerModel (real schema columns)', () => {
  function custDb({ dupe = false } = {}) {
    const client = fakeClient([
      [/^SELECT tc\.user_uuid FROM sales\.tenant_customers .*RIGHT\(/, dupe ? [{ user_uuid: C }] : []],
      [/^SELECT COUNT\(\*\) AS cnt FROM sales\.tenant_customers/, [{ cnt: '4' }]],
      [/^SELECT c\.user_uuid/, [{ user_uuid: C, name: 'রহিম', phone: '01712345678' }]],
    ]);
    pool.connect.mockResolvedValue(client);
    return client;
  }

  it('creates a shop customer with no email: user_cache by user_uuid and first_name, per-shop limit and opening due', async () => {
    const db = custDb();
    await CustomerModel.createCustomer(SCOPE, { name: ' রহিম ', phone: '01712-345678', credit_limit: 5000, opening_balance: 300 });
    const uc = db.find(/^INSERT INTO core\.user_cache/)[0];
    expect(uc.sql).toMatch(/\(user_uuid, email, first_name, phone\)/);
    expect(uc.params[1]).toBeNull();
    expect(uc.params[2]).toBe('রহিম');
    const link = db.find(/^INSERT INTO sales\.tenant_customers/)[0];
    expect(link.sql).toMatch(/credit_limit, opening_due/);
    expect(link.params).toEqual(expect.arrayContaining([T, 5000, 300]));
    expect(db.sqls().join(' ')).not.toMatch(/full_name|\buc\.uuid\b|\(uuid,/);
  });

  it('numbers customer codes under a lock', async () => {
    const db = custDb();
    await CustomerModel.createCustomer(SCOPE, { name: 'রহিম' });
    expect(db.sqls().some((s) => /pg_advisory_xact_lock/.test(s))).toBe(true);
    expect(db.find(/^INSERT INTO sales\.customers/)[0].params).toContain('CUS-00005');
  });

  it('refuses a second customer with the same phone in this shop (409)', async () => {
    custDb({ dupe: true });
    await expect(CustomerModel.createCustomer(SCOPE, { name: 'রহিম', phone: '+880 1712-345678' }))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it('refuses a negative limit or opening due', async () => {
    await expect(CustomerModel.createCustomer(SCOPE, { name: 'x', credit_limit: -1 })).rejects.toMatchObject({ statusCode: 400 });
    await expect(CustomerModel.createCustomer(SCOPE, { name: 'x', opening_balance: -5 })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('lists with the name from first/last name, per-shop money fields, and finds by phone digits', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await CustomerModel.listCustomers(SCOPE, { phone: '+880 1712-345678' });
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toMatch(/concat_ws\(' ', uc\.first_name, uc\.last_name\)/);
    expect(sql).toMatch(/uc\.user_uuid = c\.user_uuid/);
    expect(sql).toMatch(/tc\.credit_limit/);
    expect(params).toContain('1712345678');
  });

  it('purchase history is by the order\'s customer, not the cashier', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await CustomerModel.getPurchaseHistory(SCOPE, C);
    expect(pool.query.mock.calls[0][0]).toMatch(/o\.customer_uuid = \$2/);
  });

  it('update changes the per-shop limit and only touches the name of a shop-only customer (no email)', async () => {
    const db = fakeClient([
      [/^SELECT 1 FROM sales\.tenant_customers/, [{}]],
      [/^SELECT c\.user_uuid/, [{ user_uuid: C }]],
    ]);
    pool.connect.mockResolvedValue(db);
    await CustomerModel.updateCustomer(SCOPE, C, { name: 'করিম', credit_limit: 2000 });
    const uc = db.find(/^UPDATE core\.user_cache/)[0];
    expect(uc.sql).toMatch(/first_name = \$2/);
    expect(uc.sql).toMatch(/WHERE user_uuid = \$1 AND email IS NULL/);
    const tc = db.find(/^UPDATE sales\.tenant_customers/)[0];
    expect(tc.sql).toMatch(/credit_limit/);
    expect(tc.params).toEqual(expect.arrayContaining([2000, T, C]));
  });
});

// ── Dues ─────────────────────────────────────────────────────────────────────
describe('CustomerDuesModel', () => {
  function collectDb({ linked = true, due = '1000' } = {}) {
    const client = fakeClient([
      [LINK, linked ? [{}] : []],
      [DUE, [{ due, credit_limit: '0' }]],
      [/^INSERT INTO finance\.payment_methods/, []],
      [/^SELECT payment_method_uuid FROM finance\.payment_methods/, [{ payment_method_uuid: PM }]],
      [/^SELECT COUNT\(\*\) AS cnt FROM finance\.payments/, [{ cnt: '3' }]],
      [/^INSERT INTO finance\.payments/, (p) => [{ payment_uuid: 'pay-1', payment_number: p[1], payment_date: p[3], amount: p[4] }]],
      [/^SELECT t\.plan_code/, []],
    ]);
    pool.connect.mockResolvedValue(client);
    return client;
  }

  it('due = opening due + credit sales − refunds on them − collections, all for this tenant', () => {
    const sql = CustomerDuesModel.dueExpression('tc');
    expect(sql).toMatch(/tc\.opening_due/);
    expect(sql).toMatch(/SUM\(o\.due_amount\)[\s\S]*o\.customer_uuid = tc\.user_uuid[\s\S]*o\.status <> 'cancelled'/);
    expect(sql).toMatch(/SUM\(r\.refund_amount\)[\s\S]*r\.status = 'approved'/);
    expect(sql).toMatch(/SUM\(p\.amount\)[\s\S]*p\.reference_type = 'customer_due'[\s\S]*p\.reference_uuid = tc\.user_uuid/);
    expect((sql.match(/tenant_uuid = tc\.tenant_uuid/g) || []).length).toBeGreaterThanOrEqual(3);
  });

  it('collect: one locked transaction, a received payment for the customer, new due returned', async () => {
    const db = collectDb();
    const out = await CustomerDuesModel.collect(SCOPE, { customer_uuid: C, amount: 250, method: 'mobile_banking', transaction_id: 'TX9' }, U);
    const ins = db.find(/^INSERT INTO finance\.payments/)[0];
    expect(ins.sql).toMatch(/'received', 'customer_due'/);
    expect(ins.params[0]).toBe(T);
    expect(ins.params[1]).toBe('PAY-' + todayInDhaka().slice(0, 7).replace('-', '') + '-0004');
    expect(ins.params[2]).toBe(C);
    expect(ins.params[4]).toBe(250);
    expect(ins.params[5]).toBe(PM);
    expect(db.sqls().some((s) => /pg_advisory_xact_lock/.test(s))).toBe(true);
    expect(db.sqls()[db.sqls().length - 1]).toBe('COMMIT');
    expect(out).toMatchObject({ payment_number: ins.params[1], amount: 250, method: 'mobile_banking', previous_due: 1000, new_due: 750 });
  });

  it('collect: more than the due is refused and nothing is written', async () => {
    const db = collectDb({ due: '100' });
    await expect(CustomerDuesModel.collect(SCOPE, { customer_uuid: C, amount: 100.01 }, U)).rejects.toMatchObject({ statusCode: 400 });
    expect(db.find(/^INSERT INTO finance\.payments/)).toHaveLength(0);
  });

  it('collect: a customer of another shop is a 404; a malformed id a 400', async () => {
    collectDb({ linked: false });
    await expect(CustomerDuesModel.collect(SCOPE, { customer_uuid: C, amount: 1 }, U)).rejects.toMatchObject({ statusCode: 404 });
    await expect(CustomerDuesModel.collect(SCOPE, { customer_uuid: 'x', amount: 1 }, U)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('collect: books it for tenants with accounting (Dr money / Cr receivable) inside the transaction', async () => {
    const db = fakeClient([
      [LINK, [{}]],
      [DUE, [{ due: '1000', credit_limit: '0' }]],
      [/^SELECT payment_method_uuid FROM finance\.payment_methods/, [{ payment_method_uuid: PM }]],
      [/^SELECT COUNT\(\*\) AS cnt FROM finance\./, [{ cnt: '3' }]],
      [/^INSERT INTO finance\.payments/, (p) => [{ payment_uuid: 'pay-1', payment_number: p[1], amount: p[4] }]],
      [/^SELECT t\.plan_code/, [{ plan_code: 'x', code: 'x', subscription_amount: '0', features: ['accounting'], limits: {} }]], // the plan has accounting
      [/^SELECT account_uuid, account_code, account_type FROM finance\.chart_of_accounts/, (p) => p[2].map((code) => ({ account_uuid: `acc-${code}`, account_code: code, account_type: 'asset' }))],
      [/^INSERT INTO finance\.journal_entries/, [{ entry_uuid: 'je-1', entry_number: 'JE-1' }]],
    ]);
    pool.connect.mockResolvedValue(db);
    await CustomerDuesModel.collect(SCOPE, { customer_uuid: C, amount: 250, method: 'cash' }, U);
    const je = db.find(/^INSERT INTO finance\.journal_entries/)[0];
    expect(je.params).toContain('customer_collection');
    const lines = db.find(/^INSERT INTO finance\.journal_entry_lines/).map((l) => [l.params[1], l.params[4], l.params[5]]);
    expect(lines).toEqual([['acc-1000', 250, 0], ['acc-1100', 0, 250]]);
    const sqls = db.sqls();
    expect(sqls.findIndex((s) => /^INSERT INTO finance\.journal_entries/.test(s))).toBeLessThan(sqls.indexOf('COMMIT'));
  });

  it('list: customers of this tenant with their due, biggest first, searchable', async () => {
    pool.query.mockResolvedValue({ rows: [{ user_uuid: C, name: 'রহিম', phone: '01712345678', customer_code: 'CUS-00001', due: '750.00', credit_limit: '0', last_payment: '2026-11-20' }] });
    const rows = await CustomerDuesModel.list(SCOPE, { search: 'রহিম', minDue: 0.01 });
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toMatch(/tc\.tenant_uuid = \$1/);
    expect(sql).toMatch(/ORDER BY due DESC/);
    expect(sql).toMatch(/payment_date\)::text/);
    expect(params[0]).toBe(T);
    expect(rows[0]).toMatchObject({ customer_uuid: C, due: 750, credit_limit: 0 });
  });

  it('statement: 404 for a customer not in this shop; lines with running due otherwise', async () => {
    pool.query.mockResolvedValueOnce({ rows: [] });
    await expect(CustomerDuesModel.statement(SCOPE, C, {})).rejects.toMatchObject({ statusCode: 404 });

    pool.query
      .mockResolvedValueOnce({ rows: [{ user_uuid: C, name: 'রহিম', phone: '017', opening_due: '200', credit_limit: '0' }] })
      .mockResolvedValueOnce({ rows: [
        { date: '2026-11-02', kind: 'credit_sale', amount: '300', ref: 'POS-2', created_at: 'a' },
        { date: '2026-11-10', kind: 'collection', amount: '250', ref: 'PAY-1', created_at: 'b' },
      ] });
    const st = await CustomerDuesModel.statement(SCOPE, C, { start: '2026-11-01', end: '2026-11-30' });
    const [eventsSql, eventsParams] = pool.query.mock.calls[2];
    expect(eventsSql).toMatch(/order_date::text/);
    expect(eventsSql).toMatch(/return_date::text/);
    expect(eventsSql).toMatch(/payment_date::text/);
    expect(eventsParams).toEqual([T, C, '2026-11-30', BIZ]);
    expect(st.opening).toBe(200);
    expect(st.closing).toBe(250);
    expect(st.customer).toMatchObject({ customer_uuid: C, name: 'রহিম' });
  });
});

// ── Endpoints ────────────────────────────────────────────────────────────────
describe('halkhata + customer endpoints', () => {
  let app;
  const owner = () => bearer(U, 'grameen_business_tenant');
  beforeEach(() => {
    app = createApp();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(T);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null); // plan-mode business: plan features only
    jest.spyOn(CustomerDuesModel, 'list').mockResolvedValue([{ customer_uuid: C, name: 'রহিম', phone: '017', customer_code: 'CUS-1', due: 750, credit_limit: 0, last_payment: null }]);
    jest.spyOn(CustomerDuesModel, 'collect').mockResolvedValue({ payment_number: 'PAY-1', new_due: 500 });
    jest.spyOn(CustomerDuesModel, 'statement').mockResolvedValue({ closing: 500 });
    jest.spyOn(CustomerModel, 'listCustomers').mockResolvedValue([]);
    jest.spyOn(CustomerModel, 'countCustomers').mockResolvedValue(0);
  });
  afterEach(() => jest.restoreAllMocks());

  it('GET /finance/halkhata keeps the mobile shape and totals', async () => {
    const res = await request(app).get('/api/v1/finance/halkhata?search=রহিম').set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ id: C, customer_uuid: C, name: 'রহিম', due: 750 });
    expect(res.body.summary).toEqual({ total_due: 750, customer_count: 1 });
    expect(CustomerDuesModel.list).toHaveBeenCalledWith(SCOPE, expect.objectContaining({ search: 'রহিম' }));
  });

  it('POST /finance/halkhata/payment passes the body and the collector', async () => {
    const res = await request(app).post('/api/v1/finance/halkhata/payment').set(owner())
      .send({ customer_uuid: C, amount: 250, method: 'cash' });
    expect(res.status).toBe(201);
    expect(CustomerDuesModel.collect).toHaveBeenCalledWith(SCOPE, expect.objectContaining({ customer_uuid: C, amount: 250, method: 'cash' }), U);
  });

  it('GET /finance/halkhata/customers/:id/statement', async () => {
    const res = await request(app).get(`/api/v1/finance/halkhata/customers/${C}/statement?start_date=2026-11-01&end_date=2026-11-30`).set(owner());
    expect(res.status).toBe(200);
    expect(CustomerDuesModel.statement).toHaveBeenCalledWith(SCOPE, C, { start: '2026-11-01', end: '2026-11-30' });
  });

  it('halkhata is under the khata feature (works without accounting)', async () => {
    PlanModel.getForTenant.mockResolvedValue({ code: 'dokandar', features: ['pos', 'customers', 'khata'], limits: {} });
    expect((await request(app).get('/api/v1/finance/halkhata').set(owner())).status).toBe(200);
  });

  it('GET /customers?phone= looks a customer up by phone', async () => {
    const res = await request(app).get('/api/v1/customers?phone=01712345678').set(owner());
    expect(res.status).toBe(200);
    expect(CustomerModel.listCustomers).toHaveBeenCalledWith(SCOPE, expect.objectContaining({ phone: '01712345678' }));
  });
});

// ── Migration ────────────────────────────────────────────────────────────────
describe('migration 008 customer dues', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'migrations', '008_customer_dues.sql'), 'utf8');
  it('adds columns and indexes idempotently', () => {
    (sql.match(/ADD COLUMN[^\n,;]*/gi) || []).forEach((a) => expect(a).toMatch(/ADD COLUMN IF NOT EXISTS/i));
    (sql.match(/CREATE (UNIQUE )?INDEX[^\n]*/gi) || []).forEach((i) => expect(i).toMatch(/INDEX IF NOT EXISTS/i));
  });
  it.each(['customer_uuid', 'opening_due', 'credit_limit', 'email DROP NOT NULL'])('mentions %s', (s) => expect(sql).toContain(s));
  it('drops nothing except the email NOT NULL', () => {
    expect(sql.replace(/ALTER COLUMN email DROP NOT NULL/, '')).not.toMatch(/\bDROP\b/i);
  });
});

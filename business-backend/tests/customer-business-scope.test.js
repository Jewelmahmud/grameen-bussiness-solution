/**
 * Phase 1 Task 5: a customer (the person) is shared by the owner's businesses, but each business has
 * its own link: its own due, credit limit and earlier due. A due at the medicine shop is never part
 * of the grocery's halkhata.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const pool = require('../src/config/database');
const { FULL_PLAN } = require('./helpers/plans');
const CustomerModel = require('../src/models/CustomerModel');
const CustomerDuesModel = require('../src/models/CustomerDuesModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const Bookkeeper = require('../src/finance/bookkeeper');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const scopeB = { tenantUuid: T, businessUuid: B };
const RAHIM = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';

afterEach(() => { pool.query.mockReset(); pool.connect.mockReset(); jest.restoreAllMocks(); });

describe('CustomerModel.createCustomer', () => {
  /** Rahim (01712345678) is a customer of business A only. */
  function db() {
    const client = fakeClient([
      // the same-business duplicate check: only finds Rahim in A
      [/^SELECT tc\.user_uuid FROM sales\.tenant_customers tc JOIN core\.user_cache uc .* AND tc\.business_uuid = \$3/,
        (p) => (p[2] === A ? [{ user_uuid: RAHIM }] : [])],
      // the person lookup across the owner's businesses
      [/^SELECT tc\.user_uuid FROM sales\.tenant_customers tc JOIN core\.user_cache uc .* WHERE tc\.tenant_uuid = \$1 AND RIGHT/,
        [{ user_uuid: RAHIM }]],
      [/^SELECT COUNT/, [{ cnt: '0' }]],
      [/^SELECT c\.user_uuid/, [{ user_uuid: RAHIM }]],
    ]);
    pool.connect.mockResolvedValue(client);
    return client;
  }

  it("links an existing customer of business A to business B (one person, its own due in B)", async () => {
    const client = db();
    await CustomerModel.createCustomer(scopeB, { name: 'Rahim', phone: '01712345678', credit_limit: 500 });
    const link = client.find(/^INSERT INTO sales\.tenant_customers/)[0];
    expect(link.sql).toMatch(/\(tenant_uuid, business_uuid, user_uuid, credit_limit, opening_due, payment_terms_days\)/);
    expect(link.sql).toMatch(/ON CONFLICT \(tenant_uuid, business_uuid, user_uuid\) DO NOTHING/);
    expect(link.params.slice(0, 3)).toEqual([T, B, RAHIM]); // the same person, not a new one
    expect(client.find(/^INSERT INTO core\.user_cache/)).toHaveLength(0);
  });

  it('refuses the same phone twice in one business with 409', async () => {
    db();
    await expect(CustomerModel.createCustomer({ tenantUuid: T, businessUuid: A }, { name: 'Rahim', phone: '01712345678' }))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it('serialises customer creation per business', async () => {
    const client = db();
    await CustomerModel.createCustomer(scopeB, { name: 'Karim', phone: '01899999999' });
    expect(client.log[1].params[0]).toBe(`sales.tenant_customers:${T}:${B}`); // log[0] is BEGIN
  });

  it('lists customers of the active business only', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await CustomerModel.listCustomers(scopeB);
    const [sql, params] = pool.query.mock.calls[0];
    expect(String(sql)).toMatch(/tc\.business_uuid = \$2/);
    expect(params.slice(0, 2)).toEqual([T, B]);
  });
});

describe('CustomerDuesModel', () => {
  it("counts only the business's own credit sales, returns and collections in a due", () => {
    const sql = CustomerDuesModel.dueExpression('tc');
    expect(sql).toMatch(/o\.business_uuid = tc\.business_uuid/);
    expect(sql).toMatch(/r\.business_uuid = tc\.business_uuid/);
    expect(sql).toMatch(/p\.business_uuid = tc\.business_uuid/);
  });

  it('lists dues of the active business only', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await CustomerDuesModel.list(scopeB);
    const [sql, params] = pool.query.mock.calls[0];
    expect(String(sql)).toMatch(/tc\.business_uuid = \$4/);
    expect(params[3]).toBe(B);
  });

  it("refuses to collect in business B for a customer who only owes business A (404)", async () => {
    const client = fakeClient([[/^SELECT 1 FROM sales\.tenant_customers/, (p) => (p[1] === A ? [{}] : [])]]);
    pool.connect.mockResolvedValue(client);
    await expect(CustomerDuesModel.collect(scopeB, { customer_uuid: RAHIM, amount: 10 }))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(client.find(/^SELECT 1 FROM sales\.tenant_customers/)[0].sql)
      .toMatch(/tenant_uuid = \$1 AND business_uuid = \$2 AND user_uuid = \$3 FOR UPDATE/);
  });

  it('records the collection in the active business and books it there', async () => {
    const spy = jest.spyOn(Bookkeeper, 'recordCustomerCollection').mockResolvedValue(null);
    const client = fakeClient([
      [/^SELECT 1 FROM sales\.tenant_customers/, [{}]],
      [/AS due, tc\.credit_limit/, [{ due: '100', credit_limit: '0' }]],
      [/^SELECT payment_method_uuid/, [{ payment_method_uuid: 'pm' }]],
      [/^SELECT COUNT/, [{ cnt: '0' }]],
      [/^INSERT INTO finance\.payments/, [{ payment_uuid: 'p1', payment_number: 'PAY-1' }]],
    ]);
    pool.connect.mockResolvedValue(client);
    await CustomerDuesModel.collect(scopeB, { customer_uuid: RAHIM, amount: 40 });
    const insert = client.find(/^INSERT INTO finance\.payments/)[0];
    expect(insert.sql).toMatch(/\(tenant_uuid, business_uuid, payment_number,/);
    expect(insert.sql).toMatch(/VALUES \(\$1, \$10,/); // business is bound as $10
    expect(insert.params[0]).toBe(T);
    expect(insert.params[9]).toBe(B);
    expect(spy.mock.calls[0][1]).toEqual(scopeB);
  });

  it("refuses another business's statement with 404", async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await expect(CustomerDuesModel.statement(scopeB, RAHIM, {})).rejects.toMatchObject({ statusCode: 404 });
    expect(String(pool.query.mock.calls[0][0])).toMatch(/tc\.business_uuid = \$3/);
  });
});

describe('API', () => {
  it('passes the active business to the halkhata list', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(T);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(B);
    const spy = jest.spyOn(CustomerDuesModel, 'list').mockResolvedValue([]);
    const createApp = require('../src/app');
    const res = await request(createApp()).get('/api/v1/finance/halkhata')
      .set(bearer(USER_A, 'grameen_business_tenant')).set('X-Business-Id', B);
    expect(res.status).toBe(200);
    expect(spy.mock.calls[0][0]).toEqual(scopeB);
  });
});

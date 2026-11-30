/**
 * Phase 1 Task 9: two businesses of one tenant stay apart end to end (route -> controller -> model -> SQL).
 * The database is replaced by a recorder: with X-Business-Id of business A, every statement that touches
 * a per-business table must carry A and never B, and the same for B. Without the header the request lands
 * on the tenant's primary business, exactly as old single-business clients expect.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const PlanModel = require('../src/models/PlanModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const BIZ_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const PRIMARY = BIZ_A; // the tenant's first business

let log;
beforeEach(() => {
  log = [];
  pool.query.mockReset();
  pool.connect.mockReset();
  // resolveBusiness: a requested business of this tenant is accepted, none requested = primary.
  pool.query.mockImplementation(async (sql, params = []) => {
    const text = String(sql).replace(/\s+/g, ' ');
    if (/FROM business\.businesses/.test(text)) return { rows: [{ business_uuid: params.length === 2 ? params[1] : PRIMARY }], rowCount: 1 };
    log.push({ sql: text, params });
    return { rows: [{ total: '0', cnt: '0' }], rowCount: 1 };
  });
  pool.connect.mockImplementation(async () => {
    const client = fakeClient([
      [/COUNT\(\*\)/, [{ cnt: 0 }]],
      [/^INSERT INTO/, [{ employee_uuid: 'e-1', employee_code: 'EMP-0001', supplier_uuid: 's-1' }]],
    ]);
    const original = client.query.bind(client);
    client.query = async (sql, params) => {
      log.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), params });
      return original(sql, params);
    };
    return client;
  });
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
});
afterEach(() => jest.restoreAllMocks());

const owner = () => bearer(USER_A, 'grameen_business_tenant');
const BUSINESS_TABLES = /(sales\.orders|finance\.(expenses|journal_entries|general_ledger|chart_of_accounts|payments)|purchasing\.(suppliers|purchase_orders)|sales\.tenant_customers|hr\.employees)/;

/** Statements that read or write a per-business table. */
const businessStatements = () => log.filter((l) => BUSINESS_TABLES.test(l.sql) && !/pg_advisory|^BEGIN|^COMMIT|^ROLLBACK/.test(l.sql));

async function call(app, [method, path, body], businessId) {
  let req = request(app)[method](path).set(owner());
  if (businessId) req = req.set('X-Business-Id', businessId);
  return body ? req.send(body) : req;
}

const READS = [
  ['sale', ['get', '/api/v1/sales']],
  ['expense', ['get', '/api/v1/finance/expenses']],
  ['journal entry', ['get', '/api/v1/finance/journal-entries']],
  ['supplier', ['get', '/api/v1/purchasing/suppliers']],
  ['purchase order', ['get', '/api/v1/purchasing/purchase-orders']],
  ['customer due', ['get', '/api/v1/finance/halkhata']],
  ['employee', ['get', '/api/v1/hr/employees']],
];

const WRITES = [
  ['supplier', ['post', '/api/v1/purchasing/suppliers', { name: 'Rahim Traders', phone: '01711111111' }], 201],
  ['employee', ['post', '/api/v1/hr/employees', { name: 'রহিম' }], 201],
];

describe.each([['A', BIZ_A, BIZ_B], ['B', BIZ_B, BIZ_A]])('with X-Business-Id of business %s', (_label, mine, other) => {
  it.each(READS)('%s reads only this business', async (_name, route) => {
    const res = await call(createApp(), route, mine);
    expect(res.status).toBe(200);
    const statements = businessStatements();
    expect(statements.length).toBeGreaterThan(0);
    for (const s of statements) {
      expect(s.sql).toMatch(/business_uuid/);
      expect(s.params).toContain(mine);
      expect(s.params).not.toContain(other);
    }
  });

  it.each(WRITES)('%s is created in this business only', async (_name, route, status) => {
    const res = await call(createApp(), route, mine);
    expect(res.status).toBe(status);
    const inserts = businessStatements().filter((s) => /^\s*INSERT INTO/.test(s.sql));
    expect(inserts.length).toBeGreaterThan(0);
    for (const s of inserts) {
      expect(s.sql).toMatch(/business_uuid/);
      expect(s.params).toContain(mine);
      expect(s.params).not.toContain(other);
    }
  });
});

describe('a record created in A is never read through B', () => {
  it('the list that B runs asks for B only, so it cannot return what A created (suppliers, employees)', async () => {
    const app = createApp();
    await call(app, WRITES[0][1], BIZ_A);
    await call(app, WRITES[1][1], BIZ_A);
    log.length = 0;
    await call(app, READS[3][1], BIZ_B);
    await call(app, READS[6][1], BIZ_B);
    const reads = businessStatements();
    expect(reads.length).toBeGreaterThanOrEqual(2);
    for (const s of reads) {
      expect(s.params).toContain(BIZ_B);
      expect(s.params).not.toContain(BIZ_A);
    }
  });
});

describe('no X-Business-Id header (desktop POS, mobile app, older frontend)', () => {
  it.each(READS)('%s lands on the primary business', async (_name, route) => {
    const res = await call(createApp(), route, undefined);
    expect(res.status).toBe(200);
    const statements = businessStatements();
    expect(statements.length).toBeGreaterThan(0);
    for (const s of statements) expect(s.params).toContain(PRIMARY);
  });

  it('writes land on the primary business too', async () => {
    const res = await call(createApp(), WRITES[0][1], undefined);
    expect(res.status).toBe(201);
    const insert = businessStatements().find((s) => /^\s*INSERT INTO purchasing\.suppliers/.test(s.sql));
    expect(insert.params).toContain(PRIMARY);
  });
});

describe('a business that is not the tenant\'s', () => {
  it('is refused with 403 on every route, and nothing is queried', async () => {
    pool.query.mockImplementation(async (sql) => {
      if (/FROM business\.businesses/.test(String(sql))) return { rows: [], rowCount: 0 }; // not this tenant's / inactive
      log.push({ sql: String(sql), params: [] });
      return { rows: [], rowCount: 0 };
    });
    for (const [, route] of [...READS, ...WRITES.map(([n, r]) => [n, r])]) {
      // eslint-disable-next-line no-await-in-loop
      const res = await call(createApp(), route, BIZ_B);
      expect(res.status).toBe(403);
    }
    expect(businessStatements()).toHaveLength(0);
  });

  it('a malformed id is a 400', async () => {
    const res = await call(createApp(), READS[0][1], 'not-a-uuid');
    expect(res.status).toBe(400);
  });
});

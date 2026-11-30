/**
 * Phase 1 Task 4: accounts, journal, expenses, payment methods, ledger reports and the cash book
 * work on one business. Ids of another business of the same tenant are refused like another tenant's.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const pool = require('../src/config/database');
const { FULL_PLAN } = require('./helpers/plans');
const AccountingModel = require('../src/models/AccountingModel');
const LedgerReportModel = require('../src/models/LedgerReportModel');
const CashBookModel = require('../src/models/CashBookModel');
const PlanModel = require('../src/models/PlanModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const Bookkeeper = require('../src/finance/bookkeeper');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const scopeB = { tenantUuid: T, businessUuid: B };
const ACC_A = 'acca0000-0000-4000-8000-000000000001';
const ACC_B1 = 'accb0000-0000-4000-8000-000000000001';
const ACC_B2 = 'accb0000-0000-4000-8000-000000000002';
const CAT_A = 'ca7a0000-0000-4000-8000-000000000001';
const WH_A = 'd0a00000-0000-4000-8000-000000000001';

afterEach(() => { pool.query.mockReset(); pool.connect.mockReset(); jest.restoreAllMocks(); });

const lastSql = () => String(pool.query.mock.calls[pool.query.mock.calls.length - 1][0]);
const lastParams = () => pool.query.mock.calls[pool.query.mock.calls.length - 1][1];

describe('chart of accounts', () => {
  it('lists only the active business', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await AccountingModel.listAccounts(scopeB);
    expect(lastSql()).toMatch(/a\.business_uuid = \$2/);
    expect(lastParams().slice(0, 2)).toEqual([T, B]);
  });

  it('creates an account in the active business', async () => {
    const client = fakeClient([[/^INSERT INTO finance\.chart_of_accounts/, [{ account_uuid: ACC_B1 }]]]);
    pool.connect.mockResolvedValue(client);
    await AccountingModel.createAccount(scopeB, { account_code: '6000', account_name: 'Rent', account_type: 'expense' });
    const insert = client.find(/^INSERT INTO finance\.chart_of_accounts/)[0];
    expect(insert.sql).toMatch(/\(tenant_uuid, business_uuid, account_code,/);
    expect(insert.sql).toMatch(/VALUES \(\$1,\$13,/); // business is bound as $13
    expect(insert.params[0]).toBe(T);
    expect(insert.params[12]).toBe(B);
  });
});

describe('journal entries', () => {
  it("refuses an account of business A in business B's entry", async () => {
    const client = fakeClient([
      // only B's accounts are found for scope B
      [/^SELECT account_uuid, is_active FROM finance\.chart_of_accounts/, (p) => (p[1] === B
        ? p[2].filter((id) => id.startsWith('accb')).map((id) => ({ account_uuid: id, is_active: true })) : [])],
    ]);
    pool.connect.mockResolvedValue(client);
    const entry = {
      entry_date: '2026-11-21', description: 'mixed',
      lines: [{ account_uuid: ACC_B1, debit_amount: 10 }, { account_uuid: ACC_A, credit_amount: 10 }],
    };
    await expect(AccountingModel.createJournalEntry(scopeB, entry)).rejects.toMatchObject({ statusCode: 400 });
    const lookup = client.find(/^SELECT account_uuid, is_active FROM finance\.chart_of_accounts/)[0];
    expect(lookup.sql).toMatch(/tenant_uuid=\$1 AND business_uuid=\$2 AND account_uuid = ANY\(\$3::uuid\[\]\)/);
    expect(client.find(/^INSERT INTO finance\.journal_entries/)).toHaveLength(0);
  });

  it("writes a draft entry into the active business and numbers it per business", async () => {
    const client = fakeClient([
      [/^SELECT account_uuid, is_active/, (p) => p[2].map((id) => ({ account_uuid: id, is_active: true }))],
      [/^SELECT COUNT/, [{ cnt: '0' }]],
      [/^INSERT INTO finance\.journal_entries/, (p) => [{ entry_uuid: 'e1', entry_number: p[1] }]],
    ]);
    pool.connect.mockResolvedValue(client);
    await AccountingModel.createJournalEntry(scopeB, {
      entry_date: '2026-11-21', description: 'ok',
      lines: [{ account_uuid: ACC_B1, debit_amount: 10 }, { account_uuid: ACC_B2, credit_amount: 10 }],
    });
    const insert = client.find(/^INSERT INTO finance\.journal_entries/)[0];
    expect(insert.sql).toMatch(/\(tenant_uuid, business_uuid, entry_number,/);
    expect(insert.sql).toMatch(/VALUES \(\$1,\$11,/); // business is bound as $11
    expect(insert.params[10]).toBe(B);
    expect(client.find(/^SELECT COUNT/)[0].params).toEqual([T, B]);
  });

  it('lists entries of the active business only', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await AccountingModel.listJournalEntries(scopeB);
    expect(lastSql()).toMatch(/je\.business_uuid = \$2/);
  });
});

describe('expenses', () => {
  function db({ category = true, warehouse = true } = {}) {
    const client = fakeClient([
      [/^SELECT 1 FROM finance\.expense_categories/, (p) => (category && p[1] === B ? [{}] : [])],
      [/^SELECT 1 FROM inventory\.warehouses/, (p) => (warehouse && p[1] === B ? [{}] : [])],
      [/^SELECT payment_method_uuid/, [{ payment_method_uuid: 'pm' }]],
      [/^SELECT COUNT/, [{ cnt: '0' }]],
      [/^INSERT INTO finance\.expenses/, (p) => [{ expense_uuid: 'x1', expense_number: p[2] }]],
    ]);
    pool.connect.mockResolvedValue(client);
    return client;
  }

  it("refuses a category of business A while business B is active", async () => {
    const client = db({ category: false });
    await expect(AccountingModel.createExpense(scopeB, { amount: 50, category_uuid: CAT_A }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^SELECT 1 FROM finance\.expense_categories/)[0].sql)
      .toMatch(/tenant_uuid=\$1 AND business_uuid=\$2 AND category_uuid=\$3/);
  });

  it("refuses a warehouse of business A while business B is active", async () => {
    db({ warehouse: false });
    await expect(AccountingModel.createExpense(scopeB, { amount: 50, warehouse_uuid: WH_A }))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('writes the expense into the active business and books it there', async () => {
    const spy = jest.spyOn(Bookkeeper, 'recordExpense').mockResolvedValue(null);
    const client = db();
    await AccountingModel.createExpense(scopeB, { amount: 50 });
    const insert = client.find(/^INSERT INTO finance\.expenses/)[0];
    expect(insert.sql).toMatch(/\(tenant_uuid, business_uuid, expense_number,/);
    expect(insert.params.slice(0, 2)).toEqual([T, B]);
    expect(spy.mock.calls[0][1]).toEqual(scopeB);
  });

  it('lists expenses and categories of the active business only', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await AccountingModel.listExpenses(scopeB);
    expect(lastSql()).toMatch(/e\.business_uuid = \$2/);
    await AccountingModel.listExpenseCategories(scopeB);
    expect(lastSql()).toMatch(/business_uuid = \$2/);
    await AccountingModel.listPaymentMethods(scopeB);
    expect(lastSql()).toMatch(/business_uuid = \$2/);
  });
});

describe('ledger reports and cash book', () => {
  it('reads the ledger of the active business only', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await LedgerReportModel.trialBalance(scopeB, { start: '2026-11-01', end: '2026-11-21' });
    expect(lastSql()).toMatch(/a\.business_uuid = \$4/);
    expect(lastSql()).toMatch(/gl\.business_uuid = a\.business_uuid/);
    expect(lastParams()[3]).toBe(B);
  });

  it("refuses another business's account statement with 404", async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await expect(LedgerReportModel.accountStatement(scopeB, ACC_A, {})).rejects.toMatchObject({ statusCode: 404 });
    expect(String(pool.query.mock.calls[0][0])).toMatch(/a\.business_uuid = \$4/);
  });

  it('builds the cash book from the active business only', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await CashBookModel.load(scopeB, { start: '2026-11-01', end: '2026-11-21' });
    const sql = lastSql();
    for (const alias of ['o', 'r', 'p', 'e']) expect(sql).toMatch(new RegExp(`${alias}\\.business_uuid = \\$3`));
    expect(lastParams()[2]).toBe(B);
  });
});

describe('API: X-Business-Id reaches the model', () => {
  it('passes the business from the header', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(T);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    pool.query.mockImplementation(async (sql, params) => (/FROM business\.businesses/.test(sql)
      ? { rows: [{ business_uuid: params[1] || A }] } : { rows: [] }));
    const spy = jest.spyOn(AccountingModel, 'listAccounts').mockResolvedValue([]);
    const createApp = require('../src/app');
    const res = await request(createApp()).get('/api/v1/finance/accounts')
      .set(bearer(USER_A, 'grameen_business_tenant')).set('X-Business-Id', B);
    expect(res.status).toBe(200);
    expect(spy.mock.calls[0][0]).toEqual(scopeB);
  });
});

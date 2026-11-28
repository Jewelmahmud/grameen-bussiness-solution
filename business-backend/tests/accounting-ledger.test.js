/**
 * Ledger integrity (accounting slice 1): every account in an entry belongs to the tenant, entries
 * are numbered under a lock, posting re-checks the books, opening balances count, and database
 * errors never reach the user raw.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const AccountingModel = require('../src/models/AccountingModel');
const { fakeClient } = require('./helpers/fakeClient');
const { TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const BIZ = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0'; // the active business (Phase 1)
const SCOPE = { tenantUuid: T, businessUuid: BIZ };
const U = USER_A;
const CASH = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const SALES = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002';
const PARENT = 'cccccccc-cccc-4ccc-8ccc-000000000003';
const ENTRY = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

beforeEach(() => pool.connect.mockReset());

const entryData = (over = {}) => ({
  description: 'sale', lines: [{ account_uuid: CASH, debit_amount: 100 }, { account_uuid: SALES, credit_amount: 100 }], ...over,
});

function journalDb({ accounts = [{ account_uuid: CASH, is_active: true }, { account_uuid: SALES, is_active: true }], count = '7' } = {}) {
  const client = fakeClient([
    [/^SELECT account_uuid, is_active FROM finance\.chart_of_accounts WHERE tenant_uuid=\$1 AND business_uuid=\$2 AND account_uuid = ANY/, accounts],
    [/^SELECT COUNT\(\*\) AS cnt FROM finance\.journal_entries/, [{ cnt: count }]],
    [/^INSERT INTO finance\.journal_entries/, (p) => [{ entry_uuid: ENTRY, entry_number: p[1], entry_date: p[2], total_debit: p[7], total_credit: p[8], status: 'draft' }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}

describe('createJournalEntry', () => {
  const create = (data) => AccountingModel.createJournalEntry(SCOPE, data, U);

  it('numbers under a per-tenant lock inside the transaction', async () => {
    const client = journalDb();
    const out = await create(entryData());
    const sqls = client.sqls();
    const lock = sqls.findIndex((s) => /pg_advisory_xact_lock/.test(s));
    const count = sqls.findIndex((s) => /^SELECT COUNT\(\*\) AS cnt FROM finance\.journal_entries/.test(s));
    expect(lock).toBeGreaterThan(-1);
    expect(count).toBeGreaterThan(lock);
    expect(out.entry_number).toMatch(/^JE-\d{6}-0008$/);
    expect(sqls).toContain('COMMIT');
  });

  it('writes the header and every line, in order, from the checked plan', async () => {
    const client = journalDb();
    await create(entryData());
    const header = client.find(/^INSERT INTO finance\.journal_entries/)[0];
    expect(header.sql).toMatch(/entry_date::text AS entry_date/);
    expect(header.params[0]).toBe(T);
    expect(header.params[7]).toBe(100);
    expect(header.params[8]).toBe(100);
    expect(header.params[header.params.length - 2]).toBe(U); // the business is bound last
    const lines = client.find(/^INSERT INTO finance\.journal_entry_lines/);
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => l.params.slice(1, 3))).toEqual([[CASH, 1], [SALES, 2]]);
  });

  it('GUARD: an account from another tenant is refused and nothing is written', async () => {
    const client = journalDb({ accounts: [{ account_uuid: CASH, is_active: true }] }); // SALES not found for this tenant
    await expect(create(entryData())).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT INTO finance\.journal_entries/)).toHaveLength(0);
    expect(client.sqls()).toContain('ROLLBACK');
  });

  it('GUARD: an inactive account is refused', async () => {
    journalDb({ accounts: [{ account_uuid: CASH, is_active: true }, { account_uuid: SALES, is_active: false }] });
    await expect(create(entryData())).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: bad lines never open a transaction', async () => {
    await expect(create(entryData({ lines: [{ account_uuid: CASH, debit_amount: 50 }, { account_uuid: 'nope', credit_amount: 50 }] }))).rejects.toMatchObject({ statusCode: 400 });
    await expect(create(entryData({ lines: [{ account_uuid: CASH, debit_amount: 50 }, { account_uuid: SALES, credit_amount: 40 }] }))).rejects.toMatchObject({ statusCode: 400 });
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it('the same account on several lines is looked up once', async () => {
    const client = journalDb();
    await create(entryData({ lines: [{ account_uuid: CASH, debit_amount: 40 }, { account_uuid: CASH, debit_amount: 60 }, { account_uuid: SALES, credit_amount: 100 }] }));
    expect(client.find(/ANY/)[0].params[2]).toEqual([CASH, SALES]);
  });
});

function postDb({ entry = { entry_uuid: ENTRY, entry_date: '2026-11-20', status: 'draft' }, lines } = {}) {
  const rows = lines || [
    { account_uuid: CASH, debit_amount: '100.00', credit_amount: '0.00', description: null, account_type: 'asset', is_active: true },
    { account_uuid: SALES, debit_amount: '0.00', credit_amount: '100.00', description: null, account_type: 'revenue', is_active: true },
  ];
  const balances = { [CASH]: '500.00', [SALES]: '0.00' };
  const client = fakeClient([
    [/^SELECT entry_uuid, entry_date::text AS entry_date, status FROM finance\.journal_entries .* FOR UPDATE/, entry ? [entry] : []],
    [/^SELECT jl\.account_uuid.* FROM finance\.journal_entry_lines jl LEFT JOIN finance\.chart_of_accounts a/, rows],
    [/^SELECT COALESCE\(current_balance, 0\) AS balance FROM finance\.chart_of_accounts/, (p) => [{ balance: balances[p[0]] }]],
    [/^UPDATE finance\.journal_entries SET status = 'posted'/, [{ entry_uuid: ENTRY, status: 'posted' }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}

describe('postJournalEntry', () => {
  const post = () => AccountingModel.postJournalEntry(SCOPE, ENTRY, U);

  it('moves each account balance by its normal side, starting from the stored (opening-inclusive) balance', async () => {
    const client = postDb();
    await post();
    const updates = client.find(/^UPDATE finance\.chart_of_accounts SET current_balance/);
    expect(updates.map((u) => u.params)).toEqual([[600, CASH, T, BIZ], [100, SALES, T, BIZ]]); // scoped to the tenant and the business
    const gl = client.find(/^INSERT INTO finance\.general_ledger/);
    expect(gl.map((g) => g.params[7])).toEqual([600, 100]); // running balance starts at the opening balance
    expect(client.sqls()).toContain('COMMIT');
  });

  it('GUARD: refuses an entry whose stored lines do not balance', async () => {
    const client = postDb({ lines: [
      { account_uuid: CASH, debit_amount: '100.00', credit_amount: '0.00', account_type: 'asset', is_active: true },
      { account_uuid: SALES, debit_amount: '0.00', credit_amount: '90.00', account_type: 'revenue', is_active: true }] });
    await expect(post()).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT INTO finance\.general_ledger/)).toHaveLength(0);
    expect(client.sqls()).toContain('ROLLBACK');
  });

  it('GUARD: refuses a line whose account is not this tenant\'s (the join finds nothing) or is inactive', async () => {
    postDb({ lines: [
      { account_uuid: CASH, debit_amount: '100.00', credit_amount: '0.00', account_type: null, is_active: null },
      { account_uuid: SALES, debit_amount: '0.00', credit_amount: '100.00', account_type: 'revenue', is_active: true }] });
    await expect(post()).rejects.toMatchObject({ statusCode: 400 });
    postDb({ lines: [
      { account_uuid: CASH, debit_amount: '100.00', credit_amount: '0.00', account_type: 'asset', is_active: false },
      { account_uuid: SALES, debit_amount: '0.00', credit_amount: '100.00', account_type: 'revenue', is_active: true }] });
    await expect(post()).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: a posted or missing entry is refused', async () => {
    postDb({ entry: { entry_uuid: ENTRY, entry_date: '2026-11-20', status: 'posted' } });
    await expect(post()).rejects.toMatchObject({ statusCode: 409 });
    postDb({ entry: null });
    await expect(post()).rejects.toMatchObject({ statusCode: 404 });
  });

  it('locks accounts in a fixed order so two postings cannot deadlock', async () => {
    const client = postDb();
    await post();
    expect(client.find(/^SELECT jl\.account_uuid/)[0].sql).toMatch(/ORDER BY jl\.account_uuid/);
  });
});

describe('accounts', () => {
  const dup = () => Object.assign(new Error('duplicate key value violates unique constraint "chart_of_accounts_tenant_uuid_account_code_key"'), { code: '23505' });
  const data = (over = {}) => ({ account_code: '1000', account_name: 'Cash', account_type: 'asset', ...over });

  function accDb({ parentOk = true, insertError = null } = {}) {
    const client = fakeClient([
      [/^SELECT 1 FROM finance\.chart_of_accounts WHERE tenant_uuid=\$1 AND business_uuid=\$2 AND account_uuid=\$3/, parentOk ? [{}] : []],
      [/^INSERT INTO finance\.chart_of_accounts/, (p) => (insertError || [{ account_uuid: CASH, opening_balance: p[7], current_balance: p[7] }])],
    ]);
    pool.connect.mockResolvedValue(client);
    return client;
  }

  it('an opening balance is also the starting current balance', async () => {
    const client = accDb();
    await AccountingModel.createAccount(SCOPE, data({ opening_balance: 500 }), U);
    const ins = client.find(/^INSERT INTO finance\.chart_of_accounts/)[0];
    expect(ins.sql).toMatch(/opening_balance, current_balance/);
    expect(ins.params[7]).toBe(500);
  });

  it('GUARD: a duplicate code is a 409 with a readable message', async () => {
    accDb({ insertError: dup() });
    await expect(AccountingModel.createAccount(SCOPE, data(), U)).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('কোড') });
  });

  it('GUARD: a parent from another tenant is refused on create and on update', async () => {
    accDb({ parentOk: false });
    await expect(AccountingModel.createAccount(SCOPE, data({ parent_account_uuid: PARENT }), U)).rejects.toMatchObject({ statusCode: 400 });
    accDb({ parentOk: false });
    await expect(AccountingModel.updateAccount(SCOPE, CASH, { parent_account_uuid: PARENT })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: an account cannot be its own parent', async () => {
    accDb();
    await expect(AccountingModel.updateAccount(SCOPE, CASH, { parent_account_uuid: CASH })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: bad type or opening balance never opens a transaction', async () => {
    await expect(AccountingModel.createAccount(SCOPE, data({ account_type: 'income' }), U)).rejects.toMatchObject({ statusCode: 400 });
    await expect(AccountingModel.createAccount(SCOPE, data({ opening_balance: 'abc' }), U)).rejects.toMatchObject({ statusCode: 400 });
    expect(pool.connect).not.toHaveBeenCalled();
  });
});

describe('deleteAccount', () => {
  afterEach(() => pool.query.mockReset());

  it('GUARD: an account that has transactions cannot be deleted (409, deactivate instead)', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ is_system_account: false }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{}], rowCount: 1 }); // a journal line uses it
    await expect(AccountingModel.deleteAccount(SCOPE, CASH)).rejects.toMatchObject({ statusCode: 409 });
    expect(pool.query.mock.calls.filter(([sql]) => /^\s*DELETE/.test(String(sql)))).toHaveLength(0);
  });

  it('deletes an unused account', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ is_system_account: false }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });
    await expect(AccountingModel.deleteAccount(SCOPE, CASH)).resolves.toBe(true);
  });
});

describe('journal dates are plain calendar days', () => {
  afterEach(() => pool.query.mockReset());

  it('list and get return entry_date as text', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await AccountingModel.listJournalEntries(SCOPE, {});
    await AccountingModel.getJournalEntry(SCOPE, ENTRY);
    const sqls = pool.query.mock.calls.map(([sql]) => String(sql));
    expect(sqls[0]).toMatch(/entry_date::text AS entry_date/);
    expect(sqls[1]).toMatch(/entry_date::text AS entry_date/);
  });

  it('entry lines carry the Bangla account name and only this tenant\'s accounts', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await AccountingModel.getJournalEntry(SCOPE, ENTRY);
    const linesSql = pool.query.mock.calls.map(([sql]) => String(sql)).find((s) => /journal_entry_lines/.test(s));
    expect(linesSql).toMatch(/a\.account_name_bn/);
    expect(linesSql).toMatch(/a\.tenant_uuid\s*=\s*\$2/);
  });
});

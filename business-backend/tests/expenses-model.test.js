/**
 * Expenses (S3 slice 4): one locked transaction, numbers that cannot repeat, and every
 * referenced row must belong to the tenant.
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
const CAT = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const WH = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const PM = '77777777-0000-4000-8000-000000000001';
const EXP = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

function db({ category = true, warehouse = true, method = true, count = '3' } = {}) {
  const client = fakeClient([
    [/^SELECT 1 FROM finance\.expense_categories/, category ? [{}] : []],
    [/^SELECT 1 FROM inventory\.warehouses/, warehouse ? [{}] : []],
    [/^INSERT INTO finance\.payment_methods/, []],
    [/^SELECT payment_method_uuid FROM finance\.payment_methods/, [{ payment_method_uuid: PM }]],
    [/^SELECT COUNT\(\*\) AS cnt FROM finance\.expenses/, [{ cnt: count }]],
    [/^INSERT INTO finance\.expenses/, (p) => [{ expense_uuid: EXP, expense_number: p[2], amount: p[6] }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}
beforeEach(() => pool.connect.mockReset());

describe('AccountingModel.createExpense', () => {
  const create = (data) => AccountingModel.createExpense(SCOPE, data, U);

  it('numbers under a per-tenant lock inside the transaction', async () => {
    const client = db();
    const out = await create({ amount: 120, description: 'বিদ্যুৎ বিল' });
    const sqls = client.sqls();
    const lock = sqls.findIndex((s) => /pg_advisory_xact_lock/.test(s));
    const count = sqls.findIndex((s) => /^SELECT COUNT\(\*\) AS cnt FROM finance\.expenses/.test(s));
    expect(lock).toBeGreaterThan(-1);
    expect(count).toBeGreaterThan(lock);
    expect(out.expense_number).toMatch(/^EXP-\d{6}-0004$/);
    expect(sqls).toContain('COMMIT');
  });

  it('stores the cash method by default, the user and the checked references', async () => {
    const client = db();
    await create({ amount: 50, category_uuid: CAT, warehouse_uuid: WH });
    const ins = client.find(/^INSERT INTO finance\.expenses/)[0];
    // [tenant, number, category, warehouse, date, amount, method, description, receipt, user]
    expect(ins.params[0]).toBe(T);
    expect(ins.params[1]).toBe(BIZ);
    expect(ins.params[3]).toBe(CAT);
    expect(ins.params[4]).toBe(WH);
    expect(ins.params[6]).toBe(50);
    expect(ins.params[7]).toBe(PM);
    expect(ins.params[10]).toBe(U);
    expect(client.find(/^INSERT INTO finance\.payment_methods/)[0].params).toEqual([T, BIZ, 'নগদ', 'cash']);
  });

  it('GUARD: a category from another tenant is refused, nothing written', async () => {
    const client = db({ category: false });
    await expect(create({ amount: 5, category_uuid: CAT })).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT INTO finance\.expenses/)).toHaveLength(0);
    expect(client.sqls()).toContain('ROLLBACK');
  });

  it('GUARD: a warehouse from another tenant is refused', async () => {
    db({ warehouse: false });
    await expect(create({ amount: 5, warehouse_uuid: WH })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: bad amount, method and date never open a transaction', async () => {
    await expect(create({ amount: -1 })).rejects.toMatchObject({ statusCode: 400 });
    await expect(create({ amount: 1, method: 'x' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(create({ amount: 1, expense_date: 'nope' })).rejects.toMatchObject({ statusCode: 400 });
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it('GUARD: a malformed reference id is a 400, not silently dropped', async () => {
    db();
    await expect(create({ amount: 5, category_uuid: 'not-a-uuid' })).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('expense dates are plain calendar days', () => {
  afterEach(() => pool.query.mockReset());

  it('list and get return expense_date as text, so a Dhaka date never slides back a day in JSON', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await AccountingModel.listExpenses(SCOPE, {});
    await AccountingModel.getExpense(SCOPE, EXP);
    pool.query.mock.calls.forEach(([sql]) => expect(String(sql)).toMatch(/e\.expense_date::text AS expense_date/));
    expect(pool.query.mock.calls).toHaveLength(2);
  });
});

describe('expense categories: duplicate names', () => {
  afterEach(() => pool.query.mockReset());
  const dup = () => Object.assign(new Error('duplicate key value violates unique constraint "expense_categories_tenant_uuid_name_key"'), { code: '23505' });

  it('creating a name that exists is a 409 with a readable message, not the raw database error', async () => {
    pool.query.mockRejectedValue(dup());
    await expect(AccountingModel.createExpenseCategory(SCOPE, { name: 'ভাড়া' })).rejects.toMatchObject({
      statusCode: 409, message: expect.stringContaining('ক্যাটাগরি'),
    });
  });

  it('renaming to a name that exists is a 409 too', async () => {
    pool.query.mockRejectedValue(dup());
    await expect(AccountingModel.updateExpenseCategory(SCOPE, CAT, { name: 'ভাড়া' })).rejects.toMatchObject({ statusCode: 409 });
  });

  it('other database errors are left alone', async () => {
    pool.query.mockRejectedValue(new Error('boom'));
    await expect(AccountingModel.createExpenseCategory(SCOPE, { name: 'x' })).rejects.toThrow('boom');
  });
});

describe('AccountingModel.updateExpense', () => {
  it('GUARD: a zero or negative amount is refused instead of stored as 0', async () => {
    db();
    await expect(AccountingModel.updateExpense(SCOPE, EXP, { amount: 'abc' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(AccountingModel.updateExpense(SCOPE, EXP, { amount: -3 })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: a category from another tenant is refused', async () => {
    db({ category: false });
    await expect(AccountingModel.updateExpense(SCOPE, EXP, { category_uuid: CAT })).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('AccountingModel.createExpense: bookkeeping', () => {
  const Bookkeeper = require('../src/finance/bookkeeper');
  let spy;
  beforeEach(() => { spy = jest.spyOn(Bookkeeper, 'recordExpense').mockImplementation(async (c) => { c.log.push({ sql: 'BOOKED' }); return { entry_number: 'JE-1' }; }); });
  afterEach(() => spy.mockRestore());

  it('books the expense inside the transaction, with its number, amount, method and date', async () => {
    const client = db();
    await AccountingModel.createExpense(SCOPE, { amount: 120, method: 'bank_transfer', expense_date: '2026-11-19' }, U);
    expect(spy).toHaveBeenCalledTimes(1);
    const [c, tenant, args] = spy.mock.calls[0];
    expect(c).toBe(client);
    expect(tenant).toEqual(SCOPE);
    expect(args).toMatchObject({ expenseUuid: EXP, number: expect.stringMatching(/^EXP-\d{6}-0004$/), amount: 120, method: 'bank_transfer', date: '2026-11-19', userId: U });
    const sqls = client.sqls();
    expect(sqls.indexOf('BOOKED')).toBeLessThan(sqls.indexOf('COMMIT'));
  });

  it('rolls the expense back when the books cannot be written', async () => {
    spy.mockRejectedValue(new Error('books'));
    const client = db();
    await expect(AccountingModel.createExpense(SCOPE, { amount: 5 }, U)).rejects.toThrow('books');
    expect(client.sqls()).toContain('ROLLBACK');
  });
});

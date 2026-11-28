jest.mock('../src/config/database', () => require('./helpers/noDb'));

const SafeQuery = require('../src/utils/safeQuery');
const CustomerDuesModel = require('../src/models/CustomerDuesModel');
const { planWriteOff } = require('../src/sales/customerDues');
const rules = require('../src/finance/postingRules');
const { ACCOUNT, DEFAULT_ACCOUNTS } = require('../src/finance/defaultChart');
const { fakeClient } = require('./helpers/fakeClient');
const { TENANT_A, USER_A } = require('./helpers/auth');

const BIZ = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
const SCOPE = { tenantUuid: TENANT_A, businessUuid: BIZ };
const C = '99999999-9999-4999-8999-999999999999';

afterEach(() => jest.restoreAllMocks());

describe('planWriteOff', () => {
  const today = '2026-11-26';
  it('needs a reason and an amount within the due', () => {
    expect(() => planWriteOff({ amount: 50 }, { due: 100, today })).toThrow(/কারণ/);
    expect(() => planWriteOff({ amount: 0, reason: 'x' }, { due: 100, today })).toThrow();
    expect(() => planWriteOff({ amount: 150, reason: 'গ্রাহক পলাতক' }, { due: 100, today })).toThrow(/বেশি/);
    expect(() => planWriteOff({ amount: 10, reason: 'x' }, { due: 0, today })).toThrow(/বাকি নেই/);
  });
  it('returns a clean plan with today as default date', () => {
    const p = planWriteOff({ amount: '40.456', reason: ' গ্রাহক পলাতক ' }, { due: 100, today });
    expect(p).toEqual({ amount: 40.46, reason: 'গ্রাহক পলাতক', date: today });
  });
});

describe('write-off books', () => {
  it('posts Dr Bad debt / Cr Receivable, balanced', () => {
    const e = rules.customerWriteOffEntry({ number: 'PAY-1', date: '2026-11-26', amount: 40 });
    expect(e.referenceType).toBe('customer_writeoff');
    expect(e.lines).toEqual([
      { code: ACCOUNT.BAD_DEBT, debit: 40, credit: 0 },
      { code: ACCOUNT.RECEIVABLE, debit: 0, credit: 40 },
    ]);
    expect(rules.customerWriteOffEntry({ number: 'x', date: 'd', amount: 0 })).toBeNull();
  });
  it('the default chart has the bad debt expense account', () => {
    expect(DEFAULT_ACCOUNTS.find((a) => a.code === ACCOUNT.BAD_DEBT)).toMatchObject({ type: 'expense' });
  });
});

describe('CustomerDuesModel.writeOff', () => {
  function db(due = '100') {
    const client = fakeClient([
      [/^SELECT 1 FROM sales\.tenant_customers .* FOR UPDATE/, [{}]],
      [/AS due\b/, [{ due, credit_limit: '0', payment_terms_days: null }]],
      [/FROM finance\.payment_methods/, [{ payment_method_uuid: 'pm-1' }]],
      [/pg_advisory_xact_lock|COUNT\(\*\)/, [{ cnt: '0' }]],
      [/^INSERT INTO finance\.payments/, (p) => [{ payment_uuid: 'pay-1', payment_number: p[1], payment_date: '2026-11-26', amount: p[4] }]],
      [/^SELECT t\.plan_code/, []],
    ]);
    jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(client));
    return client;
  }

  it('stores a payment row of type writeoff against the customer due and returns the new due', async () => {
    const client = db('100');
    const res = await CustomerDuesModel.writeOff(SCOPE, { customer_uuid: C, amount: 40, reason: 'গ্রাহক পলাতক' }, USER_A);
    const ins = client.find(/^INSERT INTO finance\.payments/)[0];
    expect(ins.sql).toMatch(/'writeoff'/);
    expect(ins.sql).toMatch(/'customer_due'/);
    expect(res).toMatchObject({ customer_uuid: C, amount: 40, previous_due: 100, new_due: 60 });
  });

  it('refuses more than the due with 400 and writes nothing', async () => {
    const client = db('30');
    await expect(CustomerDuesModel.writeOff(SCOPE, { customer_uuid: C, amount: 40, reason: 'x' }, USER_A))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT INTO finance\.payments/)).toHaveLength(0);
  });
});

describe('CashBookModel excludes writeoff rows', () => {
  it('filters out payment_type = writeoff so bad debt write-offs never count as cash in', async () => {
    const CashBookModel = require('../src/models/CashBookModel');
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    await CashBookModel.load(SCOPE, { start: '2026-11-01', end: '2026-11-28' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatch(/payment_type\s*<>\s*'writeoff'/);
  });
});

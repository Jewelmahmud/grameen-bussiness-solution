/**
 * Journal rules (accounting slice 1): an entry is only valid if every line is usable and the two
 * sides match. Nothing is skipped silently.
 */
const { planJournal, planAccount, ACCOUNT_TYPES } = require('../src/finance/journalRules');

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002';
const today = '2026-11-20';
const plan = (data) => planJournal(data, { today });
const fails = (fn) => expect(fn).toThrow(expect.objectContaining({ statusCode: 400 }));

const good = { description: 'sale', lines: [{ account_uuid: A, debit_amount: 1000 }, { account_uuid: B, credit_amount: 1000 }] };

describe('planJournal', () => {
  it('accepts a balanced entry and returns clean lines, totals and a date', () => {
    expect(plan(good)).toEqual({
      date: today, description: 'sale', totalDebit: 1000, totalCredit: 1000,
      lines: [
        { accountUuid: A, debit: 1000, credit: 0, description: null },
        { accountUuid: B, debit: 0, credit: 1000, description: null },
      ],
    });
  });

  it('works in paisa: 0.1 + 0.2 balances 0.3', () => {
    const out = plan({ description: 'x', lines: [
      { account_uuid: A, debit_amount: '0.1' }, { account_uuid: A, debit_amount: '0.2' }, { account_uuid: B, credit_amount: '0.3' }] });
    expect(out.totalDebit).toBe(0.3);
    expect(out.totalCredit).toBe(0.3);
  });

  it('keeps a line note and a given date', () => {
    const out = plan({ ...good, entry_date: '2026-11-01', lines: [
      { account_uuid: A, debit_amount: 5, description: ' ভাড়া ' }, { account_uuid: B, credit_amount: 5 }] });
    expect(out.date).toBe('2026-11-01');
    expect(out.lines[0].description).toBe('ভাড়া');
  });

  it('GUARD: needs a description and at least two lines', () => {
    fails(() => plan({ ...good, description: '  ' }));
    fails(() => plan({ description: 'x', lines: [{ account_uuid: A, debit_amount: 5 }] }));
    fails(() => plan({ description: 'x' }));
  });

  it('GUARD: a line with a bad account id is refused, never skipped', () => {
    fails(() => plan({ description: 'x', lines: [{ account_uuid: A, debit_amount: 50 }, { account_uuid: 'not-a-uuid', credit_amount: 50 }] }));
    fails(() => plan({ description: 'x', lines: [{ account_uuid: A, debit_amount: 50 }, { credit_amount: 50 }] }));
  });

  it.each([
    ['negative amount', { account_uuid: A, debit_amount: -100 }],
    ['both debit and credit', { account_uuid: A, debit_amount: 5, credit_amount: 5 }],
    ['neither debit nor credit', { account_uuid: A }],
    ['zero amount', { account_uuid: A, debit_amount: 0, credit_amount: 0 }],
    ['text amount', { account_uuid: A, debit_amount: 'abc' }],
    ['huge amount', { account_uuid: A, debit_amount: 1e12 }],
  ])('GUARD: refuses a line with %s', (_, line) => {
    fails(() => plan({ description: 'x', lines: [line, { account_uuid: B, credit_amount: 100 }] }));
  });

  it('GUARD: refuses an entry whose sides differ by even one paisa', () => {
    fails(() => plan({ description: 'x', lines: [{ account_uuid: A, debit_amount: 100 }, { account_uuid: B, credit_amount: 100.01 }] }));
  });

  it('GUARD: refuses an impossible, malformed or future date', () => {
    fails(() => plan({ ...good, entry_date: '2026-02-30' }));
    fails(() => plan({ ...good, entry_date: 'yesterday' }));
    fails(() => plan({ ...good, entry_date: '2026-11-21' }));
  });
});

describe('planAccount', () => {
  const acc = (over) => planAccount({ account_code: '1000', account_name: 'Cash', account_type: 'asset', ...over });

  it('accepts a valid account and defaults the opening balance to 0', () => {
    expect(acc()).toMatchObject({ code: '1000', name: 'Cash', type: 'asset', openingBalance: 0 });
  });

  it('knows the five account types', () => {
    expect(ACCOUNT_TYPES).toEqual(['asset', 'liability', 'equity', 'revenue', 'expense']);
  });

  it('GUARD: needs a code, a name and a known type', () => {
    fails(() => acc({ account_code: ' ' }));
    fails(() => acc({ account_name: '' }));
    fails(() => acc({ account_type: 'income' }));
  });

  it('GUARD: an opening balance only makes sense for assets and liabilities', () => {
    expect(acc({ account_type: 'liability', opening_balance: 300 }).openingBalance).toBe(300);
    fails(() => acc({ account_type: 'revenue', opening_balance: 10 }));
    fails(() => acc({ account_type: 'expense', opening_balance: 10 }));
    fails(() => acc({ account_type: 'equity', opening_balance: 10 }));
    expect(acc({ account_type: 'revenue', opening_balance: 0 }).openingBalance).toBe(0);
  });

  it('GUARD: the opening balance must be a number within range (it can be negative for a contra balance)', () => {
    expect(acc({ opening_balance: '250.456' }).openingBalance).toBe(250.46);
    fails(() => acc({ opening_balance: 'abc' }));
    fails(() => acc({ opening_balance: 1e12 }));
  });
});

/**
 * Accounting slice 3: reports built from the ledger (pure rules).
 * Account row = { account_uuid, account_code, account_name, account_type, account_category,
 *   opening_balance, before_debit, before_credit, debit, credit }
 *   before_* = ledger movement before the period start, debit/credit = movement inside the period.
 */
const {
  trialBalance, profitAndLoss, balanceSheet, accountStatement, planRange,
} = require('../src/finance/ledgerReports');

const acc = (code, type, over = {}) => ({
  account_uuid: `u-${code}`, account_code: code, account_name: `A${code}`, account_type: type,
  account_category: type === 'expense' && code === '5000' ? 'cogs' : null,
  opening_balance: 0, before_debit: 0, before_credit: 0, debit: 0, credit: 0, ...over,
});

describe('trialBalance', () => {
  it('works out opening, movement and closing in each account\'s natural direction', () => {
    const tb = trialBalance([
      acc('1000', 'asset', { opening_balance: 500, before_debit: 100, before_credit: 50, debit: 1000, credit: 300 }),
      acc('4000', 'revenue', { debit: 0, credit: 1000 }),
    ]);
    const cash = tb.accounts.find((a) => a.account_code === '1000');
    expect(cash).toMatchObject({ opening: 550, debit: 1000, credit: 300, closing: 1250 });
    const sales = tb.accounts.find((a) => a.account_code === '4000');
    expect(sales).toMatchObject({ opening: 0, closing: 1000 });
  });

  it('puts closing balances in the debit or credit column and the two totals are equal for balanced books', () => {
    const tb = trialBalance([
      acc('1000', 'asset', { debit: 1000, credit: 300 }),
      acc('2000', 'liability', { debit: 0, credit: 200 }),
      acc('4000', 'revenue', { credit: 500 }),
    ]);
    expect(tb.accounts.map((a) => [a.account_code, a.closing_debit, a.closing_credit])).toEqual([
      ['1000', 700, 0], ['2000', 0, 200], ['4000', 0, 500],
    ]);
    expect(tb.totals.closing_debit).toBe(700);
    expect(tb.totals.closing_credit).toBe(700);
    expect(tb.balanced).toBe(true);
  });

  it('flags books that do not balance and leaves out accounts with nothing in them', () => {
    const tb = trialBalance([acc('1000', 'asset', { debit: 10 }), acc('1010', 'asset')]);
    expect(tb.balanced).toBe(false);
    expect(tb.accounts).toHaveLength(1);
  });

  it('an asset that went below zero shows on the credit side', () => {
    const tb = trialBalance([acc('1000', 'asset', { credit: 40 })]);
    expect(tb.accounts[0]).toMatchObject({ closing: -40, closing_debit: 0, closing_credit: 40 });
  });

  it('adds up to the paisa (no floating point drift)', () => {
    const tb = trialBalance([acc('1000', 'asset', { debit: 0.1 }), acc('4000', 'revenue', { credit: 0.1 })]);
    const rows = [acc('1000', 'asset', { debit: 0.1 }), acc('1010', 'asset', { debit: 0.2 }), acc('4000', 'revenue', { credit: 0.3 })];
    expect(trialBalance(rows).balanced).toBe(true);
    expect(tb.balanced).toBe(true);
  });
});

describe('profitAndLoss', () => {
  const rows = [
    acc('4000', 'revenue', { credit: 1000, debit: 100 }),
    acc('5000', 'expense', { debit: 600, credit: 0 }),
    acc('5100', 'expense', { debit: 75 }),
    acc('1000', 'asset', { debit: 5000 }),
  ];

  it('revenue less cost of goods gives gross profit, less other expenses gives net profit', () => {
    const pl = profitAndLoss(rows);
    expect(pl.revenue.total).toBe(900);
    expect(pl.cogs.total).toBe(600);
    expect(pl.gross_profit).toBe(300);
    expect(pl.expenses.total).toBe(75);
    expect(pl.net_profit).toBe(225);
    expect(pl.gross_margin_pct).toBe(33.33);
    expect(pl.net_margin_pct).toBe(25);
  });

  it('only counts revenue and expense accounts, ignoring opening balances and earlier periods', () => {
    const pl = profitAndLoss([
      acc('4000', 'revenue', { opening_balance: 9999, before_credit: 500, credit: 10 }),
      acc('1000', 'asset', { debit: 77 }),
    ]);
    expect(pl.revenue.total).toBe(10);
    expect(pl.revenue.accounts).toHaveLength(1);
  });

  it('shows a loss as a negative net profit and zero margins when there is no revenue', () => {
    const pl = profitAndLoss([acc('5100', 'expense', { debit: 40 })]);
    expect(pl.net_profit).toBe(-40);
    expect(pl.gross_margin_pct).toBe(0);
    expect(pl.net_margin_pct).toBe(0);
  });

  it('lists the accounts behind each section', () => {
    const pl = profitAndLoss(rows);
    expect(pl.revenue.accounts[0]).toMatchObject({ account_code: '4000', amount: 900 });
    expect(pl.expenses.accounts[0]).toMatchObject({ account_code: '5100', amount: 75 });
  });
});

describe('balanceSheet', () => {
  // As of a date: before_* = everything up to the date, debit/credit unused.
  const rows = [
    acc('1000', 'asset', { opening_balance: 12000, before_debit: 1000, before_credit: 75 }),
    acc('1200', 'asset', { opening_balance: 5000, before_debit: 0, before_credit: 60 }),
    acc('2000', 'liability', { opening_balance: 3000 }),
    acc('3000', 'equity', { opening_balance: 14000 }),
    acc('4000', 'revenue', { before_credit: 1000 }),
    acc('5000', 'expense', { before_debit: 60 }),
    acc('5100', 'expense', { before_debit: 75 }),
  ];

  it('assets equal liabilities plus equity plus profit to date', () => {
    const bs = balanceSheet(rows);
    expect(bs.assets.total).toBe(17865);
    expect(bs.liabilities.total).toBe(3000);
    expect(bs.equity.total).toBe(14000);
    expect(bs.profit_to_date).toBe(865);
    expect(bs.total_liabilities_and_equity).toBe(17865);
    expect(bs.balanced).toBe(true);
  });

  it('keeps a negative asset negative instead of taking its absolute value', () => {
    const bs = balanceSheet([acc('1000', 'asset', { before_credit: 30 }), acc('3000', 'equity', { before_credit: 0 })]);
    expect(bs.assets.total).toBe(-30);
    expect(bs.balanced).toBe(false);
  });
});

describe('accountStatement', () => {
  const account = acc('1000', 'asset', { opening_balance: 500 });
  const lines = [
    { date: '2026-11-01', entry_number: 'JE-1', description: 'a', debit: 100, credit: 0, created_at: '2026-11-01T10:00:00Z' },
    { date: '2026-11-03', entry_number: 'JE-2', description: 'b', debit: 0, credit: 30, created_at: '2026-11-03T10:00:00Z' },
  ];

  it('starts from the opening balance plus earlier movement and runs the balance line by line', () => {
    const st = accountStatement(account, { before_debit: 200, before_credit: 50 }, lines);
    expect(st.opening).toBe(650);
    expect(st.lines.map((l) => l.balance)).toEqual([750, 720]);
    expect(st.totals).toEqual({ debit: 100, credit: 30 });
    expect(st.closing).toBe(720);
  });

  it('runs a credit-normal account in the other direction', () => {
    const st = accountStatement(acc('2000', 'liability', { opening_balance: 100 }), { before_debit: 0, before_credit: 0 },
      [{ date: '2026-11-01', entry_number: 'JE-1', description: '', debit: 40, credit: 0, created_at: 'x' }]);
    expect(st.closing).toBe(60);
  });

  it('orders lines by date then creation time', () => {
    const st = accountStatement(account, { before_debit: 0, before_credit: 0 }, [lines[1], lines[0]]);
    expect(st.lines.map((l) => l.entry_number)).toEqual(['JE-1', 'JE-2']);
  });
});

describe('planRange', () => {
  it('defaults to the first of the month until today (Dhaka)', () => {
    const r = planRange({}, '2026-11-20');
    expect(r).toEqual({ start: '2026-11-01', end: '2026-11-20' });
  });
  it('accepts a real range', () => {
    expect(planRange({ start: '2026-10-01', end: '2026-10-31' }, '2026-11-20')).toEqual({ start: '2026-10-01', end: '2026-10-31' });
  });
  it('refuses bad dates and a reversed range with a 400', () => {
    expect(() => planRange({ start: 'x' }, '2026-11-20')).toThrow(expect.objectContaining({ statusCode: 400 }));
    expect(() => planRange({ start: '2026-02-30' }, '2026-11-20')).toThrow(expect.objectContaining({ statusCode: 400 }));
    expect(() => planRange({ start: '2026-12-01', end: '2026-11-01' }, '2026-11-20')).toThrow(expect.objectContaining({ statusCode: 400 }));
  });
});

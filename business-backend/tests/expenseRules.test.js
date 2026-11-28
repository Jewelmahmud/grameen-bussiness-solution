/**
 * Expense rules (S3 slice 4): the server decides what an expense may be.
 */
const { planExpense, MAX_AMOUNT } = require('../src/finance/expenseRules');

describe('planExpense', () => {
  const today = '2026-11-20';
  const plan = (data) => planExpense(data, { today });

  it('accepts a normal expense and defaults to cash and today', () => {
    expect(plan({ amount: '250.505', description: ' ভাড়া ' })).toEqual({
      amount: 250.51, method: 'cash', date: today, description: 'ভাড়া',
    });
  });

  it('keeps a given method and date', () => {
    expect(plan({ amount: 10, method: 'mobile_banking', expense_date: '2026-11-01' }))
      .toMatchObject({ method: 'mobile_banking', date: '2026-11-01' });
  });

  it.each([[0], [-5], ['abc'], [null], [undefined], [Infinity], [MAX_AMOUNT + 1]])(
    'GUARD: rejects amount %p', (amount) => {
      expect(() => plan({ amount })).toThrow(expect.objectContaining({ statusCode: 400 }));
    });

  it('GUARD: rejects an unknown method', () => {
    expect(() => plan({ amount: 5, method: 'bitcoin' })).toThrow(expect.objectContaining({ statusCode: 400 }));
  });

  it.each([['2026-13-01'], ['yesterday'], ['2026-02-30'], ['2026/11/01']])(
    'GUARD: rejects date %p', (d) => {
      expect(() => plan({ amount: 5, expense_date: d })).toThrow(expect.objectContaining({ statusCode: 400 }));
    });

  it('GUARD: rejects a date in the future', () => {
    expect(() => plan({ amount: 5, expense_date: '2026-11-21' })).toThrow(expect.objectContaining({ statusCode: 400 }));
  });
});

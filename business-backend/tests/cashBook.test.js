/**
 * Cash book (S3 slice 4): money in and out per payment method, built from real rows.
 */
const { buildCashBook, saleMethodType } = require('../src/finance/cashBook');

const e = (date, method, inn, out, extra = {}) => ({
  date, method, in: inn, out, kind: 'sale', ref: 'X', description: '', created_at: `${date}T10:00:00Z`, ...extra,
});

describe('saleMethodType', () => {
  it.each([
    ['cash', 'cash'], ['Cash', 'cash'], [null, 'cash'], ['', 'cash'],
    ['bkash', 'mobile_banking'], ['nagad', 'mobile_banking'], ['rocket', 'mobile_banking'], ['mobile_banking', 'mobile_banking'],
    ['card', 'card'], ['Card', 'card'],
    ['bank_transfer', 'bank_transfer'], ['bank', 'bank_transfer'],
    ['cheque', 'cheque'],
    ['halkhata', null], ['credit', null], ['due', null],
    ['barter', 'other'],
  ])('maps %p to %p', (raw, expected) => expect(saleMethodType(raw)).toBe(expected));
});

describe('buildCashBook', () => {
  const entries = [
    e('2026-11-01', 'cash', 1000, 0),
    e('2026-11-02', 'cash', 0, 300, { kind: 'expense' }),
    e('2026-11-03', 'mobile_banking', 500, 0),
    e('2026-11-03', 'cash', 200, 0, { created_at: '2026-11-03T12:00:00Z' }),
    e('2026-11-05', 'cash', 0, 100, { kind: 'supplier_payment' }),
  ];

  it('opens with everything before the start date and runs a balance per method', () => {
    const book = buildCashBook(entries, { start: '2026-11-03', end: '2026-11-30' });
    expect(book.opening).toEqual({ cash: 700, mobile_banking: 0 });
    expect(book.rows.map((r) => [r.method, r.balance])).toEqual([
      ['mobile_banking', 500], ['cash', 900], ['cash', 800],
    ]);
  });

  it('totals in, out and closing per method and overall', () => {
    const book = buildCashBook(entries, { start: '2026-11-01', end: '2026-11-30' });
    expect(book.byMethod.cash).toEqual({ opening: 0, in: 1200, out: 400, closing: 800 });
    expect(book.byMethod.mobile_banking).toEqual({ opening: 0, in: 500, out: 0, closing: 500 });
    expect(book.totals).toEqual({ opening: 0, in: 1700, out: 400, closing: 1300 });
  });

  it('leaves out rows after the end date but keeps their effect out of the closing', () => {
    const book = buildCashBook(entries, { start: '2026-11-01', end: '2026-11-02' });
    expect(book.rows).toHaveLength(2);
    expect(book.totals.closing).toBe(700);
  });

  it('can be limited to one method; opening and totals follow', () => {
    const book = buildCashBook(entries, { start: '2026-11-03', end: '2026-11-30', method: 'cash' });
    expect(book.rows.every((r) => r.method === 'cash')).toBe(true);
    expect(book.totals).toEqual({ opening: 700, in: 200, out: 100, closing: 800 });
  });

  it('orders same-day rows by creation time and rounds to paisa', () => {
    const book = buildCashBook([
      e('2026-11-01', 'cash', 0.1, 0, { created_at: '2026-11-01T09:00:00Z' }),
      e('2026-11-01', 'cash', 0.2, 0, { created_at: '2026-11-01T08:00:00Z' }),
    ], { start: '2026-11-01', end: '2026-11-01' });
    expect(book.rows.map((r) => r.balance)).toEqual([0.2, 0.3]);
  });

  it('an empty book is all zeros', () => {
    expect(buildCashBook([], { start: '2026-11-01', end: '2026-11-30' }).totals)
      .toEqual({ opening: 0, in: 0, out: 0, closing: 0 });
  });
});

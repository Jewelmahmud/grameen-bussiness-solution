const {
  bucketOfAge,
  computeFifoAgeing,
  aggregateAgeingReport,
  buildSupplierStatement,
} = require('../src/finance/ageingRules');

describe('ageingRules — bucketOfAge', () => {
  test('maps day ages to standard 0-30, 31-60, 61-90, and 90+ buckets', () => {
    expect(bucketOfAge(-2)).toBe('current');
    expect(bucketOfAge(0)).toBe('current');
    expect(bucketOfAge(30)).toBe('current');
    expect(bucketOfAge(31)).toBe('days_31_60');
    expect(bucketOfAge(60)).toBe('days_31_60');
    expect(bucketOfAge(61)).toBe('days_61_90');
    expect(bucketOfAge(90)).toBe('days_61_90');
    expect(bucketOfAge(91)).toBe('over_90');
  });
});

describe('ageingRules — computeFifoAgeing', () => {
  const asOfDate = '2026-11-26';

  test('absorbs credits against oldest debt first (opening balance, then chronological charges)', () => {
    const res = computeFifoAgeing({
      openingDue: 500,
      openingDate: '2026-07-01', // > 90 days ago
      charges: [
        { date: '2026-08-15', amount: 400 }, // 103 days -> over_90
        { date: '2026-09-10', amount: 300 }, // 77 days -> days_61_90
        { date: '2026-10-15', amount: 200 }, // 42 days -> days_31_60
        { date: '2026-11-20', amount: 100 }, // 6 days -> current
      ],
      totalCredits: 700, // pays off opening 500 + 200 of 2026-08-15 (leaves 200 in over_90)
      asOfDate,
    });

    expect(res).toEqual({
      total: 800,
      current: 100,
      days_31_60: 200,
      days_61_90: 300,
      over_90: 200,
      oldestUnpaidDate: '2026-08-15',
      overdue: 0,
      oldestDueDate: null,
    });
  });

  test('returns zeroed buckets when credits cover or exceed all charges', () => {
    const res = computeFifoAgeing({
      openingDue: 200,
      openingDate: '2026-06-01',
      charges: [{ date: '2026-11-01', amount: 300 }],
      totalCredits: 550,
      asOfDate,
    });

    expect(res).toEqual({
      total: 0,
      current: 0,
      days_31_60: 0,
      days_61_90: 0,
      over_90: 0,
      oldestUnpaidDate: null,
      overdue: 0,
      oldestDueDate: null,
    });
  });
});

describe('ageingRules — due dates and tied credits', () => {
  const two = [
    { id: 'a', date: '2026-09-01', dueDate: '2026-09-15', amount: 100 },
    { id: 'b', date: '2026-11-20', dueDate: '2026-11-25', amount: 200 },
  ];
  const run = (extra) => computeFifoAgeing({ charges: two, asOfDate: '2026-11-26', ...extra });

  test('a tied credit reduces its own charge first', () => {
    expect(run({ credits: [{ chargeId: 'b', amount: 200 }] })).toMatchObject({
      total: 100, days_61_90: 100, current: 0, overdue: 100, oldestDueDate: '2026-09-15',
    });
  });

  test('surplus and unknown tied credits reduce the oldest debt; the total is unchanged', () => {
    expect(run({ credits: [{ chargeId: 'b', amount: 250 }] })).toMatchObject({ total: 50, days_61_90: 50, current: 0 });
    expect(run({ credits: [{ chargeId: 'gone', amount: 100 }] })).toMatchObject({ total: 200, current: 200, days_61_90: 0 });
    expect(run({ credits: [{ chargeId: 'b', amount: 150 }, { chargeId: 'b', amount: 100 }], totalCredits: 10 }))
      .toMatchObject({ total: 40, days_61_90: 40 });
  });

  test('due today is not late; the day after it is', () => {
    expect(run({ asOfDate: '2026-11-25', totalCredits: 100 })).toMatchObject({ total: 200, overdue: 0, oldestDueDate: null });
    expect(run({ asOfDate: '2026-11-26', totalCredits: 100 })).toMatchObject({ overdue: 200, oldestDueDate: '2026-11-25' });
  });

  test('an opening due or a charge without a due date is never late', () => {
    const res = computeFifoAgeing({
      openingDue: 500, openingDate: '2026-01-01', charges: [{ date: '2026-01-02', amount: 10 }], asOfDate: '2026-11-26',
    });
    expect(res).toMatchObject({ total: 510, overdue: 0, oldestDueDate: null });
  });
});

describe('ageingRules — aggregateAgeingReport', () => {
  test('filters zero balances, sorts descending by total, and sums totals to 2 decimals', () => {
    const report = aggregateAgeingReport([
      { id: 'c1', name: 'Small', total: 100.25, current: 100.25, days_31_60: 0, days_61_90: 0, over_90: 0 },
      { id: 'c2', name: 'Zero', total: 0, current: 0, days_31_60: 0, days_61_90: 0, over_90: 0 },
      { id: 'c3', name: 'Big', total: 450.5, current: 50, days_31_60: 100.5, days_61_90: 200, over_90: 100 },
    ]);

    expect(report.items.map((r) => r.id)).toEqual(['c3', 'c1']);
    expect(report.totals).toEqual({
      count: 2,
      total: 550.75,
      current: 150.25,
      days_31_60: 100.5,
      days_61_90: 200,
      over_90: 100,
      overdue: 0,
    });
  });

  test('sums overdue in the report totals', () => {
    const report = aggregateAgeingReport([{ total: 5, overdue: 2.1 }, { total: 3, overdue: 1.2 }]);
    expect(report.totals.overdue).toBe(3.3);
  });
});

describe('ageingRules — buildSupplierStatement', () => {
  test('rolls pre-start transactions into opening balance and computes running payable lines', () => {
    const st = buildSupplierStatement({
      openingBalance: 100,
      start: '2026-11-01',
      end: '2026-11-26',
      events: [
        { date: '2026-10-15', kind: 'purchase_order', amount: 500, ref: 'PO-1', created_at: '2026-10-15T09:00:00Z' },
        { date: '2026-10-20', kind: 'supplier_payment', amount: 200, ref: 'PAY-1', created_at: '2026-10-20T09:00:00Z' },
        { date: '2026-11-05', kind: 'purchase_order', amount: 800, ref: 'PO-2', created_at: '2026-11-05T10:00:00Z' },
        { date: '2026-11-10', kind: 'purchase_return', amount: 150, ref: 'PR-1', created_at: '2026-11-10T10:00:00Z' },
        { date: '2026-11-15', kind: 'supplier_payment', amount: 300, ref: 'PAY-2', created_at: '2026-11-15T10:00:00Z' },
      ],
    });

    expect(st.opening).toBe(400); // 100 + 500 - 200
    expect(st.lines).toHaveLength(3);
    expect(st.lines[0]).toMatchObject({ kind: 'purchase_order', ref: 'PO-2', charge: 800, credit: 0, balance: 1200 });
    expect(st.lines[1]).toMatchObject({ kind: 'purchase_return', ref: 'PR-1', charge: 0, credit: 150, balance: 1050 });
    expect(st.lines[2]).toMatchObject({ kind: 'supplier_payment', ref: 'PAY-2', charge: 0, credit: 300, balance: 750 });
    expect(st.totals).toEqual({ charges: 800, credits: 450 });
    expect(st.closing).toBe(750);
  });
});

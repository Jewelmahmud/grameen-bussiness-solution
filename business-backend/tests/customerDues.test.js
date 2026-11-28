/**
 * Halkhata slice 1: customer dues (pure rules).
 * Design: business-frontend/docs/superpowers/specs/2026-11-21-halkhata-dues-design.md
 */
const {
  isCreditMethod, checkCreditLimit, planCollection, buildDueStatement,
} = require('../src/sales/customerDues');
const { customerCollectionEntry } = require('../src/finance/postingRules');

const TODAY = '2026-11-21';

describe('isCreditMethod', () => {
  it.each(['halkhata', 'credit', 'due', 'khata', ' Halkhata '])('%s is a credit sale', (m) => {
    expect(isCreditMethod(m)).toBe(true);
  });
  it.each(['cash', 'bkash', 'card', '', null, undefined])('%s is not', (m) => {
    expect(isCreditMethod(m)).toBe(false);
  });
});

describe('checkCreditLimit', () => {
  it('no limit (0) never blocks', () => {
    expect(() => checkCreditLimit({ due: 1e6, amount: 500, limit: 0 })).not.toThrow();
  });
  it('allows a sale that reaches the limit exactly', () => {
    expect(() => checkCreditLimit({ due: 700, amount: 300, limit: 1000 })).not.toThrow();
  });
  it('refuses a sale above the limit with a 400 naming the limit and the current due', () => {
    let err;
    try { checkCreditLimit({ due: 800, amount: 300.5, limit: 1000 }); } catch (e) { err = e; }
    expect(err).toMatchObject({ statusCode: 400 });
    expect(err.message).toMatch(/1000|১০০০|1,000/);
    expect(err.message).toMatch(/800/);
  });
  it('compares to the paisa (0.1 + 0.2 style sums do not trip it)', () => {
    expect(() => checkCreditLimit({ due: 0.1, amount: 0.2, limit: 0.3 })).not.toThrow();
  });
});

describe('planCollection', () => {
  it('defaults to cash and today', () => {
    expect(planCollection({ amount: '250' }, { due: 1000, today: TODAY })).toEqual({ amount: 250, method: 'cash', date: TODAY });
  });
  it('accepts the whole due, a known method and a past date', () => {
    expect(planCollection({ amount: 1000, method: 'mobile_banking', payment_date: '2026-11-20' }, { due: 1000, today: TODAY }))
      .toEqual({ amount: 1000, method: 'mobile_banking', date: '2026-11-20' });
  });
  it.each([
    ['zero', { amount: 0 }],
    ['negative', { amount: -5 }],
    ['text', { amount: 'abc' }],
    ['more than owed', { amount: 1000.01 }],
    ['unknown method', { amount: 10, method: 'bitcoin' }],
    ['future date', { amount: 10, payment_date: '2026-11-22' }],
    ['impossible date', { amount: 10, payment_date: '2026-02-30' }],
  ])('refuses %s with a 400', (_, body) => {
    expect(() => planCollection(body, { due: 1000, today: TODAY })).toThrow(expect.objectContaining({ statusCode: 400 }));
  });
  it('nothing owed: refuses any collection', () => {
    expect(() => planCollection({ amount: 1 }, { due: 0, today: TODAY })).toThrow(expect.objectContaining({ statusCode: 400 }));
  });
});

describe('buildDueStatement', () => {
  const ev = (date, kind, amount, ref, created_at = `${date}T10:00:00Z`) => ({ date, kind, amount, ref, created_at });
  const events = [
    ev('2026-10-20', 'credit_sale', 500, 'POS-1'),
    ev('2026-11-02', 'credit_sale', 300, 'POS-2'),
    ev('2026-11-05', 'sale_return', 100, 'RET-1'),
    ev('2026-11-10', 'collection', 250, 'PAY-1'),
  ];

  it('opening = opening due + everything before the period; lines run the due; closing at the end', () => {
    const st = buildDueStatement({ openingDue: 200, events, start: '2026-11-01', end: '2026-11-30' });
    expect(st.opening).toBe(700);
    expect(st.lines.map((l) => [l.ref, l.charge, l.credit, l.due])).toEqual([
      ['POS-2', 300, 0, 1000],
      ['RET-1', 0, 100, 900],
      ['PAY-1', 0, 250, 650],
    ]);
    expect(st.totals).toEqual({ charges: 300, credits: 350 });
    expect(st.closing).toBe(650);
  });

  it('compares real times (Date objects, to the millisecond) and on a tie puts the sale before its return and the collection', () => {
    const same = new Date('2026-11-02T10:00:00.000Z');
    const st = buildDueStatement({
      openingDue: 0,
      events: [
        { date: '2026-11-02', kind: 'collection', amount: 10, ref: 'PAY', created_at: same },
        { date: '2026-11-02', kind: 'sale_return', amount: 10, ref: 'RET', created_at: same },
        { date: '2026-11-02', kind: 'credit_sale', amount: 50, ref: 'S2', created_at: new Date('2026-11-02T09:00:00.900Z') },
        { date: '2026-11-02', kind: 'credit_sale', amount: 50, ref: 'S1', created_at: new Date('2026-11-02T09:00:00.100Z') },
        { date: '2026-11-02', kind: 'credit_sale', amount: 20, ref: 'S3', created_at: same },
      ],
      start: '2026-11-01', end: '2026-11-30',
    });
    expect(st.lines.map((l) => l.ref)).toEqual(['S1', 'S2', 'S3', 'RET', 'PAY']);
  });

  it('ignores events after the end date and sorts by date then time', () => {
    const st = buildDueStatement({
      openingDue: 0,
      events: [ev('2026-12-01', 'credit_sale', 999, 'LATER'), ev('2026-11-02', 'collection', 50, 'B', '2026-11-02T12:00:00Z'), ev('2026-11-02', 'credit_sale', 50, 'A', '2026-11-02T09:00:00Z')],
      start: '2026-11-01', end: '2026-11-30',
    });
    expect(st.lines.map((l) => l.ref)).toEqual(['A', 'B']);
    expect(st.closing).toBe(0);
  });
});

describe('customerCollectionEntry (books)', () => {
  it('money in, receivable down', () => {
    const e = customerCollectionEntry({ number: 'PAY-202611-0004', date: TODAY, amount: 250, methodType: 'mobile_banking' });
    expect(e.referenceType).toBe('customer_collection');
    expect(e.lines).toEqual([
      { code: '1020', debit: 250, credit: 0 },
      { code: '1100', debit: 0, credit: 250 },
    ]);
  });
  it('nothing to post for zero', () => {
    expect(customerCollectionEntry({ number: 'x', date: TODAY, amount: 0, methodType: 'cash' })).toBeNull();
  });
});

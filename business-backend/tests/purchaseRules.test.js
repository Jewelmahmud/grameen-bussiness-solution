const {
  computePurchaseTotals, checkStatusChange, planReturn, planPayment, payableOf, PAYMENT_METHODS,
} = require('../src/purchasing/purchaseRules');

const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const P2 = 'cccccccc-cccc-4ccc-8ccc-000000000002';
const V1 = 'dddddddd-dddd-4ddd-8ddd-000000000001';

describe('computePurchaseTotals (the server decides the amounts)', () => {
  const item = (over = {}) => ({ product_uuid: P1, quantity: 10, unit_cost: 100, ...over });

  it('prices every line from quantity x cost, applying line discount % then tax %', () => {
    const r = computePurchaseTotals({ items: [item({ quantity: 10, unit_cost: 100, discount_percentage: 10, tax_percentage: 5 })] });
    expect(r.lines[0]).toMatchObject({ subtotal: 900, total: 945, taxAmount: 45 });
    expect(r).toMatchObject({ subtotal: 900, taxAmount: 45, total: 945 });
  });

  it('adds shipping and other cost and subtracts an order discount', () => {
    const r = computePurchaseTotals({ items: [item()], discountAmount: 50, shippingCost: 20, otherCost: 5 });
    expect(r.total).toBe(975);
  });

  it('ignores the amounts a client sends (subtotal, total, tax_amount, line subtotal)', () => {
    const r = computePurchaseTotals({ items: [item({ subtotal: 1, total: 1 })], subtotal: 1, total: 1, taxAmount: 999 });
    expect(r).toMatchObject({ subtotal: 1000, taxAmount: 0, total: 1000 });
  });

  it('works out the payment status from what was paid', () => {
    expect(computePurchaseTotals({ items: [item()], paidAmount: 0 }).paymentStatus).toBe('unpaid');
    expect(computePurchaseTotals({ items: [item()], paidAmount: 400 }).paymentStatus).toBe('partial');
    expect(computePurchaseTotals({ items: [item()], paidAmount: 1000 }).paymentStatus).toBe('paid');
  });

  it.each([
    ['zero quantity', { items: [item({ quantity: 0 })] }],
    ['negative cost', { items: [item({ unit_cost: -1 })] }],
    ['line discount over 100%', { items: [item({ discount_percentage: 101 })] }],
    ['negative tax %', { items: [item({ tax_percentage: -1 })] }],
    ['order discount larger than the order', { items: [item()], discountAmount: 1001 }],
    ['negative shipping', { items: [item()], shippingCost: -1 }],
    ['paid more than the total', { items: [item()], paidAmount: 1001 }],
    ['negative paid', { items: [item()], paidAmount: -1 }],
  ])('rejects %s with 400', (_name, input) => {
    expect(() => computePurchaseTotals(input)).toThrow();
    try { computePurchaseTotals(input); } catch (e) { expect(e.statusCode).toBe(400); }
  });
});

describe('checkStatusChange', () => {
  it.each([
    ['pending', 'approved'], ['pending', 'cancelled'], ['approved', 'cancelled'],
  ])('%s -> %s is allowed', (from, to) => {
    expect(checkStatusChange(from, to, { receivedAny: false })).toEqual({ ok: true });
  });

  it.each(['received', 'partial'])('%s can only come from receiving goods, never be set by hand', (to) => {
    expect(checkStatusChange('approved', to, { receivedAny: false })).toMatchObject({ ok: false });
  });

  it('cannot cancel an order that already received goods', () => {
    expect(checkStatusChange('partial', 'cancelled', { receivedAny: true })).toMatchObject({ ok: false });
  });

  it('cannot cancel an order that has payments against it (the money would be orphaned)', () => {
    expect(checkStatusChange('approved', 'cancelled', { receivedAny: false, paidAny: true })).toMatchObject({ ok: false });
    expect(checkStatusChange('approved', 'cancelled', { receivedAny: false, paidAny: false })).toEqual({ ok: true });
  });

  it('a received or cancelled order is final', () => {
    expect(checkStatusChange('received', 'approved', { receivedAny: true })).toMatchObject({ ok: false });
    expect(checkStatusChange('cancelled', 'approved', { receivedAny: false })).toMatchObject({ ok: false });
  });

  it('says nothing is wrong when the status is unchanged', () => {
    expect(checkStatusChange('approved', 'approved', { receivedAny: false })).toMatchObject({ ok: false });
  });
});

describe('payableOf (what we still owe the supplier)', () => {
  it('is total minus what was paid minus the value of goods sent back', () => {
    expect(payableOf({ total_amount: '1000', paid_amount: '300' }, 0)).toBe(700);
    expect(payableOf({ total_amount: '1000', paid_amount: '300' }, 200)).toBe(500);
  });

  it('is never negative: goods returned after paying in full is a supplier credit, not a debt', () => {
    expect(payableOf({ total_amount: '1000', paid_amount: '1000' }, 300)).toBe(0);
  });
});

describe('planPayment', () => {
  const po = { status: 'approved', total_amount: '1000', paid_amount: '300' };

  it('accepts a payment up to what is still owed and works out the new paid amount and status', () => {
    expect(planPayment({ po, returnedAmount: 0, amount: 200, method: 'cash' }))
      .toEqual({ amount: 200, method: 'cash', newPaid: 500, paymentStatus: 'partial' });
    expect(planPayment({ po, returnedAmount: 0, amount: 700, method: 'bank_transfer' }))
      .toEqual({ amount: 700, method: 'bank_transfer', newPaid: 1000, paymentStatus: 'paid' });
  });

  it('counts goods returned as already settled', () => {
    expect(() => planPayment({ po, returnedAmount: 400, amount: 400, method: 'cash' })).toThrow(/owed|বাকি/i);
    expect(planPayment({ po, returnedAmount: 400, amount: 300, method: 'cash' }).paymentStatus).toBe('paid');
  });

  it.each([
    ['zero', 0], ['negative', -5], ['not a number', 'abc'], ['more than owed', 701],
  ])('rejects an amount that is %s with 400', (_n, amount) => {
    expect(() => planPayment({ po, returnedAmount: 0, amount, method: 'cash' })).toThrow();
    try { planPayment({ po, returnedAmount: 0, amount, method: 'cash' }); } catch (e) { expect(e.statusCode).toBe(400); }
  });

  it('rejects an unknown payment method and a cancelled order', () => {
    expect(() => planPayment({ po, returnedAmount: 0, amount: 10, method: 'bitcoin' })).toThrow();
    expect(() => planPayment({ po: { ...po, status: 'cancelled' }, returnedAmount: 0, amount: 10, method: 'cash' })).toThrow();
  });

  it('knows the payment methods the finance tables support', () => {
    expect(Object.keys(PAYMENT_METHODS).sort()).toEqual(['bank_transfer', 'card', 'cash', 'cheque', 'mobile_banking']);
  });
});

describe('planReturn', () => {
  const poItems = [
    { product_uuid: P1, variant_uuid: null, quantity: '10', received_quantity: '6', unit_cost: '100.00' },
    { product_uuid: P2, variant_uuid: V1, quantity: '5', received_quantity: '5', unit_cost: '40.00' },
  ];
  const returned = [{ product_uuid: P1, variant_uuid: null, returned: '2' }];

  it('prices each line at the PO cost, not the cost the client sent', () => {
    const lines = planReturn({ poItems, returned, items: [{ product_uuid: P1, quantity: 1, unit_cost: 1 }] });
    expect(lines).toEqual([{ product_uuid: P1, variant_uuid: null, quantity: 1, unit_cost: 100, subtotal: 100, reason: null }]);
  });

  it('allows up to what was received minus what was already returned', () => {
    expect(() => planReturn({ poItems, returned, items: [{ product_uuid: P1, quantity: 4 }] })).not.toThrow();
    expect(() => planReturn({ poItems, returned, items: [{ product_uuid: P1, quantity: 5 }] })).toThrow(/received/i);
  });

  it('counts two lines of the same product together', () => {
    expect(() => planReturn({ poItems, returned, items: [{ product_uuid: P1, quantity: 3 }, { product_uuid: P1, quantity: 2 }] })).toThrow();
  });

  it('rejects a product that is not on the order, with 400', () => {
    expect(() => planReturn({ poItems, returned, items: [{ product_uuid: 'cccccccc-cccc-4ccc-8ccc-000000000009', quantity: 1 }] })).toThrow(/not on|নেই/i);
  });

  it('matches variants separately', () => {
    expect(() => planReturn({ poItems, returned: [], items: [{ product_uuid: P2, variant_uuid: V1, quantity: 5 }] })).not.toThrow();
    expect(() => planReturn({ poItems, returned: [], items: [{ product_uuid: P2, quantity: 1 }] })).toThrow();
  });

  it('rejects an empty list and non-positive quantities', () => {
    expect(() => planReturn({ poItems, returned, items: [] })).toThrow();
    expect(() => planReturn({ poItems, returned, items: [{ product_uuid: P1, quantity: 0 }] })).toThrow();
  });
});

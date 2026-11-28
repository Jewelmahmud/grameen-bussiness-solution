const { computeTotals } = require('../src/sales/saleTotals');

const line = (subtotal, discount = 0) => ({ subtotal, discount, total: subtotal - discount });

describe('computeTotals (server decides the amounts)', () => {
  it('adds the lines, subtracts the order discount and adds tax', () => {
    const r = computeTotals({ items: [line(100), line(30, 10)], discountAmount: 5, taxAmount: 2 });
    expect(r).toEqual({ subtotal: 130, total: 117 });
  });

  it('accepts client amounts that agree with the lines (within one paisa)', () => {
    const r = computeTotals({ items: [line(100)], discountAmount: 10, subtotal: 100, totalAmount: 90.004 });
    expect(r).toEqual({ subtotal: 100, total: 90 });
  });

  it('rejects a client total that differs from the lines', () => {
    expect(() => computeTotals({ items: [line(100)], totalAmount: 1 })).toThrow(/total/i);
    try { computeTotals({ items: [line(100)], totalAmount: 1 }); } catch (e) { expect(e.statusCode).toBe(400); }
  });

  it('rejects a client subtotal that differs from the lines', () => {
    expect(() => computeTotals({ items: [line(100)], subtotal: 10 })).toThrow(/subtotal/i);
  });

  it('rejects an order discount larger than the sale', () => {
    expect(() => computeTotals({ items: [line(100)], discountAmount: 101 })).toThrow(/discount/i);
  });

  it('rejects negative discount or tax', () => {
    expect(() => computeTotals({ items: [line(100)], discountAmount: -1 })).toThrow(/discount/i);
    expect(() => computeTotals({ items: [line(100)], taxAmount: -1 })).toThrow(/tax/i);
  });

  it('ignores a missing client total and subtotal', () => {
    expect(computeTotals({ items: [line(50)], subtotal: null, totalAmount: null })).toEqual({ subtotal: 50, total: 50 });
  });
});

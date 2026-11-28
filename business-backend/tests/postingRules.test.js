/**
 * Posting rules: how each business event becomes a balanced journal entry. Pure: amounts in,
 * account codes out. Credit sales (no payment method) go to receivable.
 */
const rules = require('../src/finance/postingRules');
const { ACCOUNT } = require('../src/finance/defaultChart');

const sum = (lines, side) => Math.round(lines.reduce((s, l) => s + l[side], 0) * 100) / 100;
const balanced = (e) => expect(sum(e.lines, 'debit')).toBe(sum(e.lines, 'credit'));
const line = (e, code) => e.lines.find((l) => l.code === code);

describe('saleEntry', () => {
  const base = { number: 'POS-1', date: '2026-11-20', total: 1000 };

  it('cash sale: cash in, sales out', () => {
    const e = rules.saleEntry({ ...base, methodType: 'cash', cogs: 0 });
    expect(e).toMatchObject({ referenceType: 'sale', referenceNumber: 'POS-1', date: '2026-11-20' });
    expect(line(e, ACCOUNT.CASH)).toMatchObject({ debit: 1000, credit: 0 });
    expect(line(e, ACCOUNT.SALES)).toMatchObject({ debit: 0, credit: 1000 });
    expect(e.lines).toHaveLength(2);
    balanced(e);
  });

  it('mobile banking and card sales go to their own accounts', () => {
    expect(line(rules.saleEntry({ ...base, methodType: 'mobile_banking' }), ACCOUNT.MOBILE).debit).toBe(1000);
    expect(line(rules.saleEntry({ ...base, methodType: 'card' }), ACCOUNT.BANK).debit).toBe(1000);
  });

  it('a credit sale (no money moved) is a receivable', () => {
    const e = rules.saleEntry({ ...base, methodType: null });
    expect(line(e, ACCOUNT.RECEIVABLE)).toMatchObject({ debit: 1000 });
    expect(line(e, ACCOUNT.CASH)).toBeUndefined();
    balanced(e);
  });

  it('adds cost of goods sold against inventory when the cost is known', () => {
    const e = rules.saleEntry({ ...base, methodType: 'cash', cogs: 600.5 });
    expect(line(e, ACCOUNT.COGS)).toMatchObject({ debit: 600.5 });
    expect(line(e, ACCOUNT.INVENTORY)).toMatchObject({ credit: 600.5 });
    balanced(e);
  });

  it('no entry for a zero or negative total', () => {
    expect(rules.saleEntry({ ...base, total: 0, methodType: 'cash' })).toBeNull();
    expect(rules.saleEntry({ ...base, total: -5, methodType: 'cash' })).toBeNull();
  });
});

describe('saleRefundEntry', () => {
  const base = { number: 'RET-1', date: '2026-11-20', amount: 300 };

  it('cash refund: sales reversed, cash out', () => {
    const e = rules.saleRefundEntry({ ...base, methodType: 'cash' });
    expect(e.referenceType).toBe('sale_refund');
    expect(line(e, ACCOUNT.SALES)).toMatchObject({ debit: 300 });
    expect(line(e, ACCOUNT.CASH)).toMatchObject({ credit: 300 });
    balanced(e);
  });

  it('a refund on a credit sale reduces the receivable instead of paying cash', () => {
    const e = rules.saleRefundEntry({ ...base, methodType: null });
    expect(line(e, ACCOUNT.RECEIVABLE)).toMatchObject({ credit: 300 });
  });

  it('puts the cost of restocked goods back into inventory', () => {
    const e = rules.saleRefundEntry({ ...base, methodType: 'cash', cogsBack: 200 });
    expect(line(e, ACCOUNT.INVENTORY)).toMatchObject({ debit: 200 });
    expect(line(e, ACCOUNT.COGS)).toMatchObject({ credit: 200 });
    balanced(e);
  });

  it('no entry when nothing is refunded', () => {
    expect(rules.saleRefundEntry({ ...base, amount: 0, methodType: 'cash' })).toBeNull();
  });
});

describe('purchases', () => {
  it('goods received: inventory up, payable up', () => {
    const e = rules.purchaseReceiptEntry({ number: 'PO-1', date: '2026-11-20', value: 800 });
    expect(e.referenceType).toBe('purchase_receipt');
    expect(line(e, ACCOUNT.INVENTORY)).toMatchObject({ debit: 800 });
    expect(line(e, ACCOUNT.PAYABLE)).toMatchObject({ credit: 800 });
    balanced(e);
  });

  it('goods returned to the supplier: payable down, inventory down', () => {
    const e = rules.purchaseReturnEntry({ number: 'PR-1', date: '2026-11-20', value: 100 });
    expect(e.referenceType).toBe('purchase_return');
    expect(line(e, ACCOUNT.PAYABLE)).toMatchObject({ debit: 100 });
    expect(line(e, ACCOUNT.INVENTORY)).toMatchObject({ credit: 100 });
    balanced(e);
  });

  it('paying a supplier: payable down, money out by method', () => {
    const e = rules.supplierPaymentEntry({ number: 'PAY-1', date: '2026-11-20', amount: 250, methodType: 'bank_transfer' });
    expect(e.referenceType).toBe('supplier_payment');
    expect(line(e, ACCOUNT.PAYABLE)).toMatchObject({ debit: 250 });
    expect(line(e, ACCOUNT.BANK)).toMatchObject({ credit: 250 });
    balanced(e);
  });

  it('nothing to post for zero values', () => {
    expect(rules.purchaseReceiptEntry({ number: 'x', date: '2026-11-20', value: 0 })).toBeNull();
    expect(rules.purchaseReturnEntry({ number: 'x', date: '2026-11-20', value: 0 })).toBeNull();
    expect(rules.supplierPaymentEntry({ number: 'x', date: '2026-11-20', amount: 0, methodType: 'cash' })).toBeNull();
  });
});

describe('expenseEntry', () => {
  it('expense up, money out by method', () => {
    const e = rules.expenseEntry({ number: 'EXP-1', date: '2026-11-20', amount: 75, methodType: 'mobile_banking' });
    expect(e.referenceType).toBe('expense');
    expect(line(e, ACCOUNT.EXPENSES)).toMatchObject({ debit: 75 });
    expect(line(e, ACCOUNT.MOBILE)).toMatchObject({ credit: 75 });
    balanced(e);
  });
});

describe('every entry', () => {
  it('rounds to paisa and stays balanced', () => {
    const e = rules.saleEntry({ number: 'x', date: '2026-11-20', total: 100.005, methodType: 'cash', cogs: 33.333 });
    balanced(e);
    e.lines.forEach((l) => {
      expect(Math.round(l.debit * 100)).toBe(l.debit * 100);
      expect(Math.round(l.credit * 100)).toBe(l.credit * 100);
    });
  });
});

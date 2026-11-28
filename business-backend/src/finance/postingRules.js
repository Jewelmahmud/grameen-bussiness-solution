/**
 * Posting rules: how each business event becomes a balanced journal entry.
 * Pure functions: amounts in, `{ date, description, referenceType, referenceNumber, lines:[{code, debit, credit}] }`
 * out (or null when there is nothing to post). The server's own numbers are used, never the client's.
 */
const { round2 } = require('../purchasing/purchaseRules');
const { ACCOUNT, accountForMethod } = require('./defaultChart');

const Dr = (code, amount) => ({ code, debit: round2(amount), credit: 0 });
const Cr = (code, amount) => ({ code, debit: 0, credit: round2(amount) });
const positive = (n) => Number.isFinite(Number(n)) && round2(n) > 0;

function entry({ date, description, referenceType, referenceNumber, lines }) {
  const debit = round2(lines.reduce((s, l) => s + l.debit, 0));
  const credit = round2(lines.reduce((s, l) => s + l.credit, 0));
  // by construction these always match; refuse to build anything else
  if (debit !== credit) throw new Error(`posting rule produced an unbalanced entry (${referenceType})`);
  return { date, description, referenceType, referenceNumber, lines };
}

/** methodType null = credit sale: the customer owes it, so the debit goes to receivable. */
function saleEntry({ number, date, total, methodType, cogs = 0, tax = 0, shipping = 0 }) {
  if (!positive(total)) return null;
  const totalRounded = round2(total);
  const taxAmt = positive(tax) ? round2(tax) : 0;
  const shipAmt = positive(shipping) ? round2(shipping) : 0;
  const useBreakdown = taxAmt + shipAmt > 0 && round2(taxAmt + shipAmt) <= totalRounded;
  const lines = [Dr(methodType === null ? ACCOUNT.RECEIVABLE : accountForMethod(methodType), totalRounded)];
  if (useBreakdown) {
    const netSales = round2(totalRounded - taxAmt - shipAmt);
    if (positive(netSales)) lines.push(Cr(ACCOUNT.SALES, netSales));
    if (positive(taxAmt)) lines.push(Cr(ACCOUNT.TAX_PAYABLE, taxAmt));
    if (positive(shipAmt)) lines.push(Cr(ACCOUNT.SHIPPING_INCOME, shipAmt));
  } else {
    lines.push(Cr(ACCOUNT.SALES, totalRounded));
  }
  if (positive(cogs)) lines.push(Dr(ACCOUNT.COGS, cogs), Cr(ACCOUNT.INVENTORY, cogs));
  return entry({ date, description: `বিক্রয় ${number}`, referenceType: 'sale', referenceNumber: number, lines });
}

function saleRefundEntry({ number, date, amount, methodType, cogsBack = 0, damagedCost = 0 }) {
  if (!positive(amount)) return null;
  const lines = [Dr(ACCOUNT.SALES, amount), Cr(methodType === null ? ACCOUNT.RECEIVABLE : accountForMethod(methodType), amount)];
  const goodCogs = positive(cogsBack) ? round2(cogsBack) : 0;
  const damagedCogs = positive(damagedCost) ? round2(damagedCost) : 0;
  const totalCogsOffset = round2(goodCogs + damagedCogs);
  if (positive(goodCogs)) lines.push(Dr(ACCOUNT.INVENTORY, goodCogs));
  if (positive(damagedCogs)) lines.push(Dr(ACCOUNT.DAMAGED_LOSS, damagedCogs));
  if (positive(totalCogsOffset)) lines.push(Cr(ACCOUNT.COGS, totalCogsOffset));
  return entry({ date, description: `বিক্রয় ফেরত ${number}`, referenceType: 'sale_refund', referenceNumber: number, lines });
}

function purchaseReceiptEntry({ number, date, value }) {
  if (!positive(value)) return null;
  return entry({
    date, description: `পণ্য গ্রহণ ${number}`, referenceType: 'purchase_receipt', referenceNumber: number,
    lines: [Dr(ACCOUNT.INVENTORY, value), Cr(ACCOUNT.PAYABLE, value)],
  });
}

function purchaseReturnEntry({ number, date, value }) {
  if (!positive(value)) return null;
  return entry({
    date, description: `সরবরাহকারীকে ফেরত ${number}`, referenceType: 'purchase_return', referenceNumber: number,
    lines: [Dr(ACCOUNT.PAYABLE, value), Cr(ACCOUNT.INVENTORY, value)],
  });
}

/** A debit note on a supplier: we owe less, and the goods are worth less to us. */
function debitNoteEntry({ number, date, value }) {
  if (!positive(value)) return null;
  return entry({
    date, description: `ডেবিট নোট ${number}`, referenceType: 'debit_note', referenceNumber: number,
    lines: [Dr(ACCOUNT.PAYABLE, value), Cr(ACCOUNT.INVENTORY, value)],
  });
}

function debitNoteCancelEntry({ number, date, value }) {
  if (!positive(value)) return null;
  return entry({
    date, description: `ডেবিট নোট বাতিল ${number}`, referenceType: 'debit_note_cancel', referenceNumber: number,
    lines: [Dr(ACCOUNT.INVENTORY, value), Cr(ACCOUNT.PAYABLE, value)],
  });
}

/** Transport, duty and the like paid to bring goods in: part of what the stock cost. */
function landedCostEntry({ number, date, amount, methodType }) {
  if (!positive(amount)) return null;
  return entry({
    date, description: `ল্যান্ডেড কস্ট ${number}`, referenceType: 'landed_cost', referenceNumber: number,
    lines: [Dr(ACCOUNT.INVENTORY, amount), Cr(accountForMethod(methodType), amount)],
  });
}

function supplierPaymentEntry({ number, date, amount, methodType }) {
  if (!positive(amount)) return null;
  return entry({
    date, description: `সরবরাহকারীকে পেমেন্ট ${number}`, referenceType: 'supplier_payment', referenceNumber: number,
    lines: [Dr(ACCOUNT.PAYABLE, amount), Cr(accountForMethod(methodType), amount)],
  });
}

/** Money paid to a supplier before the goods: the supplier now owes it to the business. */
function supplierAdvanceEntry({ number, date, amount, methodType }) {
  if (!positive(amount)) return null;
  return entry({
    date, description: `সরবরাহকারীকে অগ্রিম ${number}`, referenceType: 'supplier_advance', referenceNumber: number,
    lines: [Dr(ACCOUNT.SUPPLIER_ADVANCE, amount), Cr(accountForMethod(methodType), amount)],
  });
}

/** An advance used against a purchase order: no money moves. */
function advanceApplicationEntry({ number, date, amount }) {
  if (!positive(amount)) return null;
  return entry({
    date, description: `অগ্রিম সমন্বয় ${number}`, referenceType: 'advance_application', referenceNumber: number,
    lines: [Dr(ACCOUNT.PAYABLE, amount), Cr(ACCOUNT.SUPPLIER_ADVANCE, amount)],
  });
}

/** What a customer already owed before the shop kept dues here: receivable against owner's equity. */
function customerOpeningDueEntry({ name, date, amount }) {
  if (!positive(amount)) return null;
  return entry({
    date, description: `আগের বাকি ${name || ''}`.trim(), referenceType: 'customer_opening_due', referenceNumber: null,
    lines: [Dr(ACCOUNT.RECEIVABLE, amount), Cr(ACCOUNT.EQUITY, amount)],
  });
}

function expenseEntry({ number, date, amount, methodType, accountCode = ACCOUNT.EXPENSES, accountUuid = null }) {
  if (!positive(amount)) return null;
  const drLine = accountUuid
    ? { accountUuid, code: accountCode, debit: round2(amount), credit: 0 }
    : Dr(accountCode || ACCOUNT.EXPENSES, amount);
  return entry({
    date, description: `খরচ ${number}`, referenceType: 'expense', referenceNumber: number,
    lines: [drLine, Cr(accountForMethod(methodType), amount)],
  });
}

/** A customer pays off part of their due: money comes in, receivable goes down. */
function customerCollectionEntry({ number, date, amount, methodType }) {
  if (!positive(amount)) return null;
  return entry({
    date, description: `বাকি আদায় ${number}`, referenceType: 'customer_collection', referenceNumber: number,
    lines: [Dr(accountForMethod(methodType), amount), Cr(ACCOUNT.RECEIVABLE, amount)],
  });
}

/** Uncollectable customer due written off as bad debt expense: Dr Bad Debt / Cr Receivable. */
function customerWriteOffEntry({ number, date, amount, reason = '' }) {
  if (!positive(amount)) return null;
  const suffix = String(reason || '').trim();
  const description = suffix ? `অনাদায়ী পাওনা মওকুফ ${number}: ${suffix}` : `অনাদায়ী পাওনা মওকুফ ${number}`;
  return entry({
    date, description, referenceType: 'customer_writeoff', referenceNumber: number,
    lines: [Dr(ACCOUNT.BAD_DEBT, amount), Cr(ACCOUNT.RECEIVABLE, amount)],
  });
}

/** Reverse a posted journal entry by flipping debit and credit on each line. */
function reversalEntry({ original, date, reason = '' }) {
  if (!original || !Array.isArray(original.lines) || original.lines.length < 2) {
    throw new Error('রিভার্স করার জন্য বৈধ জার্নাল লাইন প্রয়োজন');
  }
  const suffix = String(reason || '').trim();
  const baseDesc = `রিভার্সাল ${original.entry_number || ''}`.trim();
  const description = suffix ? `${baseDesc}: ${suffix}` : baseDesc;
  const lines = original.lines.map((l) => ({
    accountUuid: l.account_uuid,
    debit: round2(Number(l.credit_amount || 0)),
    credit: round2(Number(l.debit_amount || 0)),
    description: l.description ? `রিভার্স: ${l.description}` : description,
  }));
  return entry({
    date,
    description,
    referenceType: 'reversal',
    referenceNumber: original.entry_number || null,
    lines,
  });
}

module.exports = {
  supplierAdvanceEntry, advanceApplicationEntry, customerOpeningDueEntry, debitNoteEntry, debitNoteCancelEntry, landedCostEntry,
  saleEntry, saleRefundEntry, purchaseReceiptEntry, purchaseReturnEntry, supplierPaymentEntry, expenseEntry, customerCollectionEntry, customerWriteOffEntry, reversalEntry,
};

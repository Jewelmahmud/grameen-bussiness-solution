/**
 * Halkhata (customer dues): mapping the API shapes and building what the screens send.
 * The server decides (dues, limits, what may be collected); these checks only mirror its rules.
 */
import { termProblem, termValue } from './paymentTerms';

export { money, monthRange, PAYMENT_METHODS } from '../finance/financeData';

const num = (v) => Number(v || 0);
const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const text = (v) => String(v == null ? '' : v).trim();
const isNumber = (v) => text(v) !== '' && Number.isFinite(Number(v));

export const phoneDigits = (v) => String(v || '').replace(/\D/g, '');
/** A Bangladeshi mobile number: 01XXXXXXXXX, optionally with 880 in front. */
export const isBdPhone = (v) => /^(880)?01\d{9}$/.test(phoneDigits(v));

export function normalizeDueRow(row = {}) {
  return {
    id: row.customer_uuid || row.id,
    name: row.name || '',
    phone: row.phone || '',
    code: row.customer_code || '',
    due: num(row.due),
    creditLimit: num(row.credit_limit),
    lastPayment: row.last_payment ? String(row.last_payment).slice(0, 10) : '',
    // money the shop holds for this customer (the advance view only)
    ...(num(row.advance) > 0 ? { advance: num(row.advance) } : {}),
  };
}

const EVENTS = { credit_sale: 'বাকিতে বিক্রয়', sale_return: 'ফেরত', collection: 'আদায়', writeoff: 'মওকুফ (অনাদায়ী)' };
export const eventLabel = (kind) => EVENTS[kind] || kind || '';

export function normalizeStatement(st = {}) {
  const c = st.customer || {};
  return {
    start: st.start,
    end: st.end,
    customer: { id: c.customer_uuid, name: c.name || '', phone: c.phone || '', code: c.customer_code || '', creditLimit: num(c.credit_limit) },
    opening: num(st.opening),
    closing: num(st.closing),
    totals: { charges: num(st.totals && st.totals.charges), credits: num(st.totals && st.totals.credits) },
    lines: (st.lines || []).map((l) => ({
      date: String(l.date || '').slice(0, 10), kind: l.kind, ref: l.ref || '', charge: num(l.charge), credit: num(l.credit), due: num(l.due),
      ...(l.due_date ? { dueDate: String(l.due_date).slice(0, 10) } : {}),
    })),
  };
}

export function collectProblem({ amount, due, advance }) {
  if (!isNumber(amount) || round2(amount) <= 0) return 'আদায়ের পরিমাণ দিন (শূন্যের বেশি)';
  if (!advance && round2(amount) > round2(due)) return 'আদায় বাকির চেয়ে বেশি হতে পারে না';
  return null;
}

export function buildCollectPayload({ customerId, amount, method, date, reference, note, advance }) {
  const body = { customer_uuid: customerId, amount: round2(amount), method: method || 'cash' };
  if (advance) body.advance = true;
  if (date) body.payment_date = date;
  if (text(reference)) body.transaction_id = text(reference);
  if (text(note)) body.notes = text(note);
  return body;
}

export function writeOffProblem({ amount, due, reason }) {
  if (!isNumber(amount) || round2(amount) <= 0) return 'মওকুফের পরিমাণ দিন (শূন্যের বেশি)';
  if (round2(due) <= 0) return 'এই গ্রাহকের কোনো বাকি নেই';
  if (round2(amount) > round2(due)) return 'মওকুফ বাকির চেয়ে বেশি হতে পারে না';
  if (!text(reason)) return 'মওকুফের কারণ দিন';
  return null;
}

export function buildWriteOffPayload({ customerId, amount, reason, date }) {
  const body = { customer_uuid: customerId, amount: round2(amount), reason: text(reason) };
  if (date) body.payment_date = date;
  return body;
}

export function customerProblem({ name, phone, openingDue, creditLimit, termDays }) {
  if (!text(name)) return 'গ্রাহকের নাম দিন';
  if (!isBdPhone(phone)) return 'সঠিক ফোন নম্বর দিন (01XXXXXXXXX)';
  if (text(openingDue) !== '' && (!isNumber(openingDue) || Number(openingDue) < 0)) return 'আগের বাকি সঠিক নয়';
  if (text(creditLimit) !== '' && (!isNumber(creditLimit) || Number(creditLimit) < 0)) return 'বাকির সীমা সঠিক নয়';
  return termProblem(termDays);
}

export function buildCustomerPayload({ name, phone, openingDue, creditLimit, termDays }) {
  const body = { name: text(name), phone: phoneDigits(phone) };
  if (isNumber(openingDue) && Number(openingDue) > 0) body.opening_due = round2(openingDue);
  if (isNumber(creditLimit) && Number(creditLimit) > 0) body.credit_limit = round2(creditLimit);
  if (text(termDays) !== '') body.payment_terms_days = termValue(termDays);
  return body;
}

/** A customer row from /customers (+ due from GET /customers/:id) → what the POS shows. */
export const pickedCustomer = (row = {}, due) => ({
  id: row.user_uuid,
  name: row.name || '',
  phone: row.phone || '',
  due: num(due !== undefined ? due : row.due),
  creditLimit: num(row.credit_limit),
  termDays: row.payment_terms_days ?? null,
});

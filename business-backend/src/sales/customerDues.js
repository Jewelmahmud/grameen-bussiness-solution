/**
 * Customer dues (halkhata / baki), pure rules. A customer's due is never stored: it is
 * opening due + credit sales − refunds on returned credit sales − collections, read from the rows.
 * Design: business-frontend/docs/superpowers/specs/2026-11-21-halkhata-dues-design.md
 */
const { round2, PAYMENT_METHODS } = require('../purchasing/purchaseRules');
const { isRealDate } = require('../finance/expenseRules');

const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });
const tk = (n) => `৳${round2(n).toFixed(2)}`;

/** Sale payment methods that mean "the customer owes it" (same list the cash book leaves out). */
const CREDIT_METHODS = Object.freeze(['halkhata', 'credit', 'due', 'khata']);
const isCreditMethod = (method) => CREDIT_METHODS.includes(String(method || '').trim().toLowerCase());

/** A credit sale may not take the customer above their limit (0 = no limit). */
function checkCreditLimit({ due, amount, limit }) {
  const max = round2(limit);
  if (!(max > 0)) return;
  const after = round2(Number(due || 0) + Number(amount || 0));
  if (after > max) {
    throw bad(`বাকির সীমা ${tk(max)} ছাড়িয়ে যাবে: বর্তমান বাকি ${tk(due)}, এই বিক্রয় ${tk(amount)}`);
  }
}

/**
 * Validate a due collection. With `advance: true` the customer may pay more than they owe; the
 * balance then goes below zero and the next credit sale uses it.
 * @returns {{amount:number, method:string, date:string, advance?:true}}
 */
function planCollection(body = {}, { due, today }) {
  const raw = body.amount;
  const amount = typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '') ? Number(raw) : NaN;
  if (!Number.isFinite(amount) || round2(amount) <= 0) throw bad('পরিমাণ (amount) শূন্যের বেশি হতে হবে');
  const advance = body.advance === true;
  const owed = round2(due);
  if (!advance && owed <= 0) throw bad('এই গ্রাহকের কোনো বাকি নেই');
  if (!advance && round2(amount) > owed) throw bad(`আদায় (${tk(amount)}) বাকির (${tk(owed)}) চেয়ে বেশি হতে পারে না`);
  if (round2(amount) > 999999999) throw bad('পরিমাণ (amount) অনেক বড়');

  const method = body.method === undefined || body.method === null || body.method === '' ? 'cash' : String(body.method);
  if (!Object.prototype.hasOwnProperty.call(PAYMENT_METHODS, method)) throw bad('পেমেন্ট পদ্ধতি অবৈধ (method)');

  const date = body.payment_date ? String(body.payment_date) : today;
  if (!isRealDate(date)) throw bad('তারিখ অবৈধ (payment_date)');
  if (date > today) throw bad('ভবিষ্যতের তারিখে আদায় লেখা যাবে না');

  return { amount: round2(amount), method, date, ...(advance ? { advance: true } : {}) };
}

/**
 * Validate a customer bad-debt write-off: requires a non-empty reason and an amount within the current due.
 * @returns {{amount:number, reason:string, date:string}}
 */
function planWriteOff(body = {}, { due, today }) {
  const raw = body.amount;
  const amount = typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '') ? Number(raw) : NaN;
  if (!Number.isFinite(amount) || round2(amount) <= 0) throw bad('পরিমাণ (amount) শূন্যের বেশি হতে হবে');
  const owed = round2(due);
  if (owed <= 0) throw bad('এই গ্রাহকের কোনো বাকি নেই');
  if (round2(amount) > owed) throw bad(`মওকুফ (${tk(amount)}) বাকির (${tk(owed)}) চেয়ে বেশি হতে পারে না`);
  if (round2(amount) > 999999999) throw bad('পরিমাণ (amount) অনেক বড়');

  const reason = String(body.reason ?? body.notes ?? body.note ?? '').trim();
  if (!reason) throw bad('মওকুফের কারণ দিন (reason)');

  const date = body.date || body.payment_date ? String(body.date || body.payment_date) : today;
  if (!isRealDate(date)) throw bad('তারিখ অবৈধ (payment_date)');
  if (date > today) throw bad('ভবিষ্যতের তারিখে মওকুফ লেখা যাবে না');

  return { amount: round2(amount), reason, date };
}

const KIND_ORDER = { credit_sale: 0, sale_return: 1, collection: 2, writeoff: 3 };
const timeOf = (v) => {
  const t = v instanceof Date ? v.getTime() : Date.parse(v);
  return Number.isNaN(t) ? 0 : t;
};
/** By day, then by real creation time (to the millisecond), then a sale before its return and the collection. */
const byTime = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1
  : (timeOf(a.created_at) - timeOf(b.created_at)) || ((KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9)));

/**
 * One customer's dues for a period.
 * @param events [{date, kind:'credit_sale'|'sale_return'|'collection', amount, ref, created_at, due_date?}]
 *        amount is always positive; a credit sale adds to the due, the others take away.
 */
function buildDueStatement({ openingDue = 0, events = [], start, end }) {
  const sorted = events.filter((e) => e.date <= end).sort(byTime);
  const sign = (e) => (e.kind === 'credit_sale' ? 1 : -1);
  let running = round2(openingDue);
  for (const e of sorted) if (e.date < start) running = round2(running + sign(e) * Number(e.amount));
  const opening = running;

  const totals = { charges: 0, credits: 0 };
  const lines = sorted.filter((e) => e.date >= start).map((e) => {
    const amount = round2(e.amount);
    const charge = sign(e) > 0 ? amount : 0;
    const credit = sign(e) > 0 ? 0 : amount;
    running = round2(running + charge - credit);
    totals.charges = round2(totals.charges + charge);
    totals.credits = round2(totals.credits + credit);
    const line = { date: e.date, kind: e.kind, ref: e.ref, charge, credit, due: running, created_at: e.created_at };
    if (charge && e.due_date) line.due_date = e.due_date;
    return line;
  });

  return { start, end, opening, lines, totals, closing: running };
}

module.exports = { CREDIT_METHODS, isCreditMethod, checkCreditLimit, planCollection, planWriteOff, buildDueStatement };

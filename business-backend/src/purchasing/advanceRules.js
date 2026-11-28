/**
 * Money paid to a supplier before the goods, and using it against a purchase order later.
 * Pure rules. Design: business-frontend/docs/superpowers/specs/2026-11-28-receivables-purchasing-approvals-design.md §1
 */
const { round2, PAYMENT_METHODS } = require('./purchaseRules');
const { isRealDate } = require('../finance/expenseRules');

const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });
const tk = (n) => `৳${round2(n).toFixed(2)}`;

const toAmount = (raw) => (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '') ? Number(raw) : NaN);

/** @returns {{amount:number, method:string, date:string}} */
function planSupplierAdvance(body = {}, { today }) {
  const amount = toAmount(body.amount);
  if (!Number.isFinite(amount) || round2(amount) <= 0) throw bad('পরিমাণ (amount) শূন্যের বেশি হতে হবে');
  if (amount > 999999999) throw bad('পরিমাণ (amount) অনেক বড়');
  const method = body.method === undefined || body.method === null || body.method === '' ? 'cash' : String(body.method);
  if (!Object.prototype.hasOwnProperty.call(PAYMENT_METHODS, method)) throw bad('পেমেন্ট পদ্ধতি অবৈধ (method)');
  const date = body.payment_date ? String(body.payment_date) : today;
  if (!isRealDate(date)) throw bad('তারিখ অবৈধ (payment_date)');
  if (date > today) throw bad('ভবিষ্যতের তারিখে অগ্রিম লেখা যাবে না');
  return { amount: round2(amount), method, date };
}

/** No amount given = as much as possible. Never more than the advance left or than the order owes. */
function planAdvanceApplication(body = {}, { available, payable }) {
  const left = round2(available);
  const owed = round2(payable);
  if (left <= 0) throw bad('এই সরবরাহকারীর কোনো অগ্রিম বাকি নেই');
  if (owed <= 0) throw bad('এই ক্রয় আদেশে কোনো বাকি নেই');
  const given = body.amount !== undefined && body.amount !== null && body.amount !== '';
  const amount = given ? toAmount(body.amount) : Math.min(left, owed);
  if (!Number.isFinite(amount) || round2(amount) <= 0) throw bad('পরিমাণ (amount) শূন্যের বেশি হতে হবে');
  if (round2(amount) > left) throw bad(`অগ্রিমের চেয়ে বেশি সমন্বয় করা যাবে না: অগ্রিম ${tk(left)}`);
  if (round2(amount) > owed) throw bad(`ক্রয় আদেশের বাকির চেয়ে বেশি সমন্বয় করা যাবে না: বাকি ${tk(owed)}`);
  return { amount: round2(amount) };
}

module.exports = { planSupplierAdvance, planAdvanceApplication };

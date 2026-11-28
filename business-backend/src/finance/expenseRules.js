/**
 * Pure rules for an expense: what the server accepts, whatever the client sends.
 */
const { PAYMENT_METHODS, round2 } = require('../purchasing/purchaseRules');
const SecurityUtils = require('../utils/security');

/** finance.expenses.amount is DECIMAL(15,2); keep well inside it. */
const MAX_AMOUNT = 999999999;

const bad = (message) => { const err = new Error(message); err.statusCode = 400; return err; };

function isRealDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** @returns {{amount:number, method:string, date:string, description:string|null}} */
function planExpense(data = {}, { today }) {
  const amount = typeof data.amount === 'number' || typeof data.amount === 'string' ? Number(data.amount) : NaN;
  if (data.amount === '' || !Number.isFinite(amount) || amount <= 0) throw bad('পরিমাণ ইতিবাচক সংখ্যা হতে হবে (amount)');
  if (amount > MAX_AMOUNT) throw bad('পরিমাণ অনেক বেশি (amount too large)');

  const method = data.method === undefined || data.method === null || data.method === '' ? 'cash' : data.method;
  if (!Object.prototype.hasOwnProperty.call(PAYMENT_METHODS, method)) throw bad('পেমেন্ট পদ্ধতি অবৈধ (payment method)');

  const date = data.expense_date === undefined || data.expense_date === null || data.expense_date === '' ? today : data.expense_date;
  if (!isRealDate(date)) throw bad('তারিখ অবৈধ (expense_date)');
  if (date > today) throw bad('ভবিষ্যতের তারিখে খরচ যোগ করা যাবে না (expense_date)');

  const description = data.description ? SecurityUtils.sanitizeString(String(data.description), { maxLength: 1000 }) || null : null;
  return { amount: round2(amount), method, date, description };
}

module.exports = { planExpense, MAX_AMOUNT, isRealDate };

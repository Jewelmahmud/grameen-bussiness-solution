/**
 * Payment terms and due dates, pure rules. A party (customer / supplier) may have a term in days;
 * a credit sale or purchase order gets a due date from the date given, else from that term.
 * Design: business-frontend/docs/superpowers/specs/2026-11-26-due-dates-payment-terms-design.md
 */
const { addDays } = require('../billing/billingRules');
const { isRealDate } = require('./expenseRules');

const MAX_TERM_DAYS = 365;
const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });
const empty = (value) => value === null || (typeof value === 'string' && value.trim() === '');

/**
 * A term from a request. undefined = not sent (keep what is there); '' / null = no term;
 * otherwise a whole number of days. Anything else is refused, never rounded.
 */
function parseTermDays(value) {
  if (value === undefined) return undefined;
  if (empty(value)) return null;
  const days = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isInteger(days) || days < 0 || days > MAX_TERM_DAYS) {
    throw bad(`বাকির মেয়াদ ০ থেকে ${MAX_TERM_DAYS} দিনের পূর্ণ সংখ্যা হতে হবে (payment_terms_days)`);
  }
  return days;
}

/**
 * When a sale / purchase of date `from` (YYYY-MM-DD) is to be paid.
 * @returns {string|null} null = no due date (never counted as late)
 */
function resolveDueDate({ given, from, termDays } = {}) {
  if (given !== undefined && !empty(given)) {
    const date = String(given).trim();
    if (!isRealDate(date)) throw bad('পরিশোধের তারিখ অবৈধ (due_date)');
    if (date < from) throw bad('পরিশোধের তারিখ বিক্রয় / ক্রয়ের তারিখের আগে হতে পারে না (due_date)');
    return date;
  }
  if (termDays === null || termDays === undefined) return null;
  return addDays(from, termDays);
}

module.exports = { MAX_TERM_DAYS, parseTermDays, resolveDueDate };

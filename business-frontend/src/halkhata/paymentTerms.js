/**
 * Payment terms and due dates on the screens. The server decides; these only mirror its rules.
 * A term is a whole number of days (empty = none); a due date counts from the sale / purchase date.
 */
import { todayInDhaka } from '../finance/financeData';

export const MAX_TERM_DAYS = 365;
const empty = (v) => v === null || v === undefined || String(v).trim() === '';

export function termProblem(value) {
  if (empty(value)) return null;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 0 || days > MAX_TERM_DAYS) {
    return 'বাকির মেয়াদ ০ থেকে ৩৬৫ দিনের পূর্ণ সংখ্যা হতে হবে';
  }
  return null;
}

/** What to send: null clears the term. Check termProblem first. */
export const termValue = (value) => (empty(value) ? null : Number(value));

/** The date a term gives from `today` (YYYY-MM-DD), or '' without a term. */
export function defaultDueDate(termDays, today = todayInDhaka()) {
  if (empty(termDays)) return '';
  const [year, month, day] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + Number(termDays))).toISOString().slice(0, 10);
}

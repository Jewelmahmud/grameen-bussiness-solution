/** Expenses and the cash book: mapping the API shapes and building what the pages send. */
import { PAYMENT_METHODS } from '../purchasing/purchaseData';

export { PAYMENT_METHODS };

const num = (v) => Number(v || 0);
const day = (v) => (v ? String(v).slice(0, 10) : '');

export const methodLabel = (method) => {
  const found = PAYMENT_METHODS.find((m) => m.value === method);
  return found ? found.label : (method === 'other' ? 'অন্যান্য' : method || '');
};

const KINDS = {
  sale: 'বিক্রয়',
  sale_refund: 'বিক্রয় ফেরত',
  expense: 'খরচ',
  supplier_payment: 'সরবরাহকারীকে পেমেন্ট',
  payment_received: 'প্রাপ্ত পেমেন্ট',
  landed_cost: 'ল্যান্ডেড কস্ট',
};

export const kindLabel = (kind) => KINDS[kind] || kind || '';

export function normalizeExpense(row = {}) {
  const byLabel = PAYMENT_METHODS.find((m) => m.label === row.payment_method_name);
  const method = row.payment_method_type || row.method || (byLabel && byLabel.value) || 'cash';
  return {
    id: row.expense_uuid,
    number: row.expense_number || '',
    date: day(row.expense_date),
    amount: num(row.amount),
    categoryId: row.category_uuid || null,
    categoryName: row.category_name || '',
    method,
    methodName: row.payment_method_name || '',
    description: row.description || '',
  };
}

/** Body for POST /finance/expenses: optional fields only when filled. */
export function buildExpensePayload({ amount, date, method, categoryId, accountId, description }) {
  const body = { amount: Number(amount), expense_date: date, method };
  if (categoryId) body.category_uuid = categoryId;
  if (accountId) body.account_uuid = accountId;
  const note = String(description || '').trim();
  if (note) body.description = note;
  return body;
}

export function normalizeCashBook(book = {}) {
  const totals = book.totals || {};
  return {
    start: book.start,
    end: book.end,
    totals: { opening: num(totals.opening), in: num(totals.in), out: num(totals.out), closing: num(totals.closing) },
    methods: Object.entries(book.byMethod || {}).map(([method, b]) => ({
      method, label: methodLabel(method), opening: num(b.opening), in: num(b.in), out: num(b.out), closing: num(b.closing),
    })),
    rows: (book.rows || []).map((r) => ({
      date: day(r.date), method: r.method, kind: r.kind, ref: r.ref || '', description: r.description || '',
      in: num(r.in), out: num(r.out), balance: num(r.balance),
    })),
  };
}

/** Today's date in Bangladesh (UTC+6, no daylight saving), as YYYY-MM-DD; the server dates documents the same way. */
export const todayInDhaka = (now = new Date()) => new Date(now.getTime() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** First of the month to today (in Dhaka), as YYYY-MM-DD: the default range and default document date. */
export function monthRange(now = new Date()) {
  const end = todayInDhaka(now);
  return { start: `${end.slice(0, 7)}-01`, end };
}

export const money = (n) => {
  const v = Number(n || 0);
  return `${v < 0 ? '-' : ''}৳${Math.abs(v).toLocaleString('bn-BD')}`;
};

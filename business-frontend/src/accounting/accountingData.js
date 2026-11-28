/**
 * Accounting screens: mapping the API shapes and building what the pages send.
 * The server decides (journal rules, opening balances, reports); these checks only mirror
 * its rules so the user sees the problem before sending.
 */
export { money, monthRange } from '../finance/financeData';

const num = (v) => Number(v || 0);
const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const day = (v) => (v ? String(v).slice(0, 10) : '');
const text = (v) => String(v == null ? '' : v).trim();

export const ACCOUNT_TYPES = [
  { value: 'asset', label: 'সম্পদ' },
  { value: 'liability', label: 'দায়' },
  { value: 'equity', label: 'মূলধন' },
  { value: 'revenue', label: 'আয়' },
  { value: 'expense', label: 'ব্যয়' },
];
const TYPE_ORDER = ACCOUNT_TYPES.map((t) => t.value);

export const typeLabel = (type) => (ACCOUNT_TYPES.find((t) => t.value === type) || {}).label || type || '';

const STATUS = { draft: 'খসড়া', posted: 'পোস্ট হয়েছে', cancelled: 'বাতিল' };
export const statusLabel = (s) => STATUS[s] || s || '';

const REFERENCES = {
  sale: 'বিক্রয়',
  sale_refund: 'বিক্রয় ফেরত',
  purchase_receipt: 'পণ্য গ্রহণ',
  purchase_return: 'সরবরাহকারীকে ফেরত',
  supplier_payment: 'সরবরাহকারীকে পেমেন্ট',
  expense: 'খরচ',
  reversal: 'রিভার্সাল',
  customer_collection: 'বাকি আদায়',
  account_transfer: 'অ্যাকাউন্ট ট্রান্সফার',
};
export const referenceLabel = (r) => (r ? REFERENCES[r] || r : 'হাতে লেখা');

export function normalizeAccount(row = {}) {
  return {
    id: row.account_uuid,
    code: row.account_code || '',
    name: row.account_name || '',
    nameBn: row.account_name_bn || '',
    displayName: row.account_name_bn || row.account_name || '',
    type: row.account_type || '',
    category: row.account_category || null,
    isSystem: Boolean(row.is_system_account),
    isActive: row.is_active !== false,
    opening: num(row.opening_balance),
    balance: num(row.current_balance),
  };
}

export const canHaveOpening = (account) => account && (account.type === 'asset' || account.type === 'liability');

export function groupAccounts(accounts = []) {
  return TYPE_ORDER
    .map((type) => ({
      type,
      label: typeLabel(type),
      accounts: accounts.filter((a) => a.type === type).sort((x, y) => String(x.code).localeCompare(String(y.code))),
    }))
    .filter((g) => g.accounts.length > 0);
}

const isAmount = (v) => text(v) !== '' && Number.isFinite(Number(v));

export function accountProblem({ code, name, type, opening } = {}) {
  if (!text(code)) return 'অ্যাকাউন্ট কোড দিন';
  if (!text(name)) return 'অ্যাকাউন্টের নাম দিন';
  if (!TYPE_ORDER.includes(type)) return 'অ্যাকাউন্টের ধরন বেছে নিন';
  if (text(opening) !== '' && !isAmount(opening)) return 'প্রারম্ভিক জের সঠিক সংখ্যা নয়';
  return null;
}

export function buildAccountPayload({ code, name, nameBn, type, opening }) {
  const body = { account_code: text(code), account_name: text(name), account_type: type };
  if (text(nameBn)) body.account_name_bn = text(nameBn);
  if (text(opening) !== '' && Number(opening) !== 0) body.opening_balance = Number(opening);
  return body;
}

export function normalizeEntry(row = {}) {
  return {
    id: row.entry_uuid,
    number: row.entry_number || '',
    date: day(row.entry_date),
    description: row.description || '',
    referenceType: row.reference_type || null,
    referenceNumber: row.reference_number || '',
    debit: num(row.total_debit),
    credit: num(row.total_credit),
    status: row.status || 'draft',
    isReversed: Boolean(row.is_reversed),
    lines: (row.lines || []).map((l) => ({
      accountId: l.account_uuid,
      accountCode: l.account_code || '',
      accountName: l.account_name_bn || l.account_name || '',
      description: l.description || '',
      debit: num(l.debit_amount),
      credit: num(l.credit_amount),
    })),
  };
}

export const emptyLine = () => ({ accountId: '', debit: '', credit: '', description: '' });

const isBlank = (l) => !l.accountId && text(l.debit) === '' && text(l.credit) === '';

export function lineTotals(lines = []) {
  const debit = round2(lines.reduce((s, l) => s + (isAmount(l.debit) ? Number(l.debit) : 0), 0));
  const credit = round2(lines.reduce((s, l) => s + (isAmount(l.credit) ? Number(l.credit) : 0), 0));
  const difference = round2(debit - credit);
  return { debit, credit, difference, balanced: debit > 0 && difference === 0 };
}

export function journalProblem({ description, lines = [] }) {
  if (!text(description)) return 'এন্ট্রির বিবরণ দিন';
  const used = lines.filter((l) => !isBlank(l));
  if (used.length < 2) return 'কমপক্ষে দুটি লাইন দিন';
  for (let i = 0; i < used.length; i += 1) {
    const l = used[i];
    if (!l.accountId) return `লাইন ${i + 1}: অ্যাকাউন্ট বেছে নিন`;
    const dr = isAmount(l.debit) ? Number(l.debit) : 0;
    const cr = isAmount(l.credit) ? Number(l.credit) : 0;
    const badText = (text(l.debit) !== '' && !isAmount(l.debit)) || (text(l.credit) !== '' && !isAmount(l.credit));
    if (badText || dr < 0 || cr < 0 || (dr > 0) === (cr > 0)) return `লাইন ${i + 1}: হয় ডেবিট অথবা ক্রেডিট দিন (একটি, শূন্যের বেশি)`;
  }
  if (!lineTotals(used).balanced) return 'ডেবিট ও ক্রেডিটের মোট সমান নয়';
  return null;
}

export function buildJournalPayload({ date, description, lines = [] }) {
  return {
    entry_date: date,
    description: text(description),
    lines: lines.filter((l) => !isBlank(l)).map((l) => {
      const line = {
        account_uuid: l.accountId,
        debit_amount: isAmount(l.debit) ? Number(l.debit) : 0,
        credit_amount: isAmount(l.credit) ? Number(l.credit) : 0,
      };
      if (text(l.description)) line.description = text(l.description);
      return line;
    }),
  };
}

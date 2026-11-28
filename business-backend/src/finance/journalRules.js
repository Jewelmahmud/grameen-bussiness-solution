/**
 * Pure rules for the books: what a journal entry and an account may be.
 * Nothing is skipped or corrected silently; anything unusable is a 400.
 */
const { round2 } = require('../purchasing/purchaseRules');
const { isRealDate } = require('./expenseRules');
const SecurityUtils = require('../utils/security');

const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'revenue', 'expense'];

/** Only these can start with a balance; the other side of it goes to owner's equity. */
const OPENING_TYPES = ['asset', 'liability'];

/** finance DECIMAL(15,2) with room to sum many lines. */
const MAX_AMOUNT = 999999999;

const bad = (message) => { const err = new Error(message); err.statusCode = 400; return err; };

const amountOf = (v) => {
  if (v === undefined || v === null || v === '') return 0;
  if (typeof v !== 'number' && typeof v !== 'string') return NaN;
  return Number(v);
};

/**
 * @returns {{date:string, description:string, totalDebit:number, totalCredit:number,
 *            lines:Array<{accountUuid:string, debit:number, credit:number, description:string|null}>}}
 */
function planJournal(data = {}, { today }) {
  const description = SecurityUtils.sanitizeString(String(data.description || ''), { maxLength: 1000 });
  if (!description) throw bad('বিবরণ প্রয়োজন (description)');

  const raw = Array.isArray(data.lines) ? data.lines : [];
  if (raw.length < 2) throw bad('কমপক্ষে দুটি এন্ট্রি লাইন প্রয়োজন (lines)');

  const date = data.entry_date === undefined || data.entry_date === null || data.entry_date === '' ? today : data.entry_date;
  if (!isRealDate(date)) throw bad('তারিখ অবৈধ (entry_date)');
  if (date > today) throw bad('ভবিষ্যতের তারিখে এন্ট্রি করা যাবে না (entry_date)');

  const lines = raw.map((line, i) => {
    const n = i + 1;
    if (!line || !SecurityUtils.isValidUUID(line.account_uuid)) throw bad(`লাইন ${n}: অ্যাকাউন্ট অবৈধ (account_uuid)`);
    const debit = amountOf(line.debit_amount);
    const credit = amountOf(line.credit_amount);
    if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0) throw bad(`লাইন ${n}: পরিমাণ অবৈধ`);
    if (debit > MAX_AMOUNT || credit > MAX_AMOUNT) throw bad(`লাইন ${n}: পরিমাণ অনেক বেশি`);
    if ((debit > 0) === (credit > 0)) throw bad(`লাইন ${n}: শুধু ডেবিট অথবা শুধু ক্রেডিট দিন`);
    const note = line.description ? SecurityUtils.sanitizeString(String(line.description), { maxLength: 500 }) : '';
    return { accountUuid: line.account_uuid, debit: round2(debit), credit: round2(credit), description: note || null };
  });

  const totalDebit = round2(lines.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(lines.reduce((s, l) => s + l.credit, 0));
  if (totalDebit !== totalCredit) throw bad('ডেবিট এবং ক্রেডিট সমান হতে হবে');

  return { date, description, totalDebit, totalCredit, lines };
}

/** @returns {{code:string, name:string, type:string, openingBalance:number}} */
function planAccount(data = {}) {
  const code = SecurityUtils.sanitizeString(String(data.account_code || ''), { maxLength: 50 });
  const name = SecurityUtils.sanitizeString(String(data.account_name || ''), { maxLength: 255 });
  if (!name) throw bad('অ্যাকাউন্টের নাম প্রয়োজন');
  if (!code) throw bad('অ্যাকাউন্ট কোড প্রয়োজন');
  if (!ACCOUNT_TYPES.includes(data.account_type)) throw bad(`অ্যাকাউন্ট ধরন অবৈধ (${ACCOUNT_TYPES.join('/')})`);

  const opening = amountOf(data.opening_balance);
  if (!Number.isFinite(opening) || Math.abs(opening) > MAX_AMOUNT) throw bad('প্রারম্ভিক জের অবৈধ (opening_balance)');
  if (round2(opening) !== 0 && !OPENING_TYPES.includes(data.account_type)) {
    throw bad('প্রারম্ভিক জের শুধু সম্পদ (asset) ও দায় (liability) অ্যাকাউন্টে দেওয়া যায়');
  }
  return { code, name, type: data.account_type, openingBalance: round2(opening) };
}

module.exports = { planJournal, planAccount, ACCOUNT_TYPES, OPENING_TYPES, MAX_AMOUNT };

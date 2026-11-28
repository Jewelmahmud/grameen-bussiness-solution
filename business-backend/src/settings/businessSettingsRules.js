/** Pure rules of per business settings: invoice number prefix and texts, weekly off days, holidays. */
const SecurityUtils = require('../utils/security');
const { isRealDate } = require('../finance/expenseRules');

const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });
const TEXTS = { invoice_header: 500, invoice_footer: 500, invoice_terms: 2000 };
/** Prefixes other documents are numbered with: an invoice must not look like (or be counted as) one. */
const RESERVED = ['QTN', 'PRO', 'SO', 'CHN', 'PO', 'PR', 'GRN', 'DN', 'PAY', 'EXP', 'JE', 'REQ'];
const PREFIX_RE = /^[A-Z0-9]{1,8}$/;

/** Only the fields given are returned; empty text clears a field. */
function planSettings(body = {}) {
  const out = {};
  if (body.number_prefix !== undefined) {
    const prefix = String(body.number_prefix || '').trim().toUpperCase();
    if (prefix && !PREFIX_RE.test(prefix)) throw bad('নম্বরের আদ্যক্ষর ১ থেকে ৮টি ইংরেজি অক্ষর বা সংখ্যা হবে (prefix)');
    if (RESERVED.includes(prefix)) throw bad(`${prefix} অন্য ডকুমেন্টের জন্য রাখা; অন্য আদ্যক্ষর দিন`);
    out.number_prefix = prefix || null;
  }
  for (const [key, max] of Object.entries(TEXTS)) {
    if (body[key] !== undefined) {
      const text = String(body[key] || '').trim();
      if (text.length > max) throw bad(`লেখা অনেক বড় (সর্বোচ্চ ${max} অক্ষর)`);
      out[key] = text ? SecurityUtils.sanitizeString(text, { maxLength: max }) : null;
    }
  }
  if (body.weekly_off_days !== undefined) {
    if (!Array.isArray(body.weekly_off_days)) throw bad('সাপ্তাহিক ছুটির দিন সঠিক নয় (weekly_off_days)');
    const days = [...new Set(body.weekly_off_days.map(Number))];
    if (days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw bad('সাপ্তাহিক ছুটির দিন সঠিক নয় (weekly_off_days)');
    if (days.length > 6) throw bad('সপ্তাহের সাত দিনই ছুটি হতে পারে না');
    out.weekly_off_days = days.sort((a, b) => a - b);
  }
  return out;
}

function planHoliday(body = {}) {
  const date = String(body.holiday_date || '').slice(0, 10);
  if (!isRealDate(date)) throw bad('ছুটির তারিখ অবৈধ (holiday_date)');
  const name = SecurityUtils.sanitizeString(String(body.name || '').trim(), { maxLength: 150 });
  if (!name) throw bad('ছুটির নাম লিখুন (name)');
  return { date, name };
}

/** PREFIX[-BRANCH]-YYMMDD-#####, within sales.orders.order_number (50 characters). */
function invoiceNumber({ prefix = null, branchCode = null, stamp, random }) {
  const branch = branchCode ? `-${String(branchCode).slice(0, 20)}` : '';
  return `${prefix || 'POS'}${branch}-${stamp}-${random}`;
}

module.exports = { planSettings, planHoliday, invoiceNumber, RESERVED };

/**
 * Pure rules for purchase requisitions and goods received notes. No database.
 */
const SecurityUtils = require('../utils/security');
const { isRealDate } = require('../finance/expenseRules');

const MAX_LINES = 200;
const MAX_QUANTITY = 999999999;

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const bad = (message) => fail(400, message);

/** Trimmed text or null; longer than `max` is refused rather than cut. */
function optionalText(value, max, label) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (text.length > max) throw bad(`${label} ${max} অক্ষরের মধ্যে রাখুন`);
  return text;
}

function uuidOf(value, label) {
  if (!SecurityUtils.isValidUUID(String(value || ''))) throw bad(`${label} অবৈধ`);
  return String(value);
}

const optionalUuid = (value, label) => (value ? uuidOf(value, label) : null);

/** Zero or more, to three decimals; empty means zero. */
function quantityOf(value, label) {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > MAX_QUANTITY) throw bad(`${label} সঠিক নয়`);
  return Math.round(n * 1000) / 1000;
}

function linesOf(items) {
  if (!Array.isArray(items) || items.length === 0) throw bad('অন্তত একটি পণ্য দিন (items)');
  if (items.length > MAX_LINES) throw bad(`একবারে সর্বোচ্চ ${MAX_LINES}টি পণ্য দেওয়া যায়`);
  return items;
}

function planRequisition(body = {}) {
  const seen = new Set();
  const items = linesOf(body.items).map((raw = {}) => {
    const productUuid = uuidOf(raw.product_uuid, 'পণ্য (product_uuid)');
    const variantUuid = optionalUuid(raw.variant_uuid, 'ভ্যারিয়েন্ট (variant_uuid)');
    const key = `${productUuid}:${variantUuid || ''}`;
    if (seen.has(key)) throw bad('একই পণ্য দুবার দেওয়া হয়েছে');
    seen.add(key);
    const quantity = quantityOf(raw.quantity, 'পরিমাণ (quantity)');
    if (quantity <= 0) throw bad('পরিমাণ শূন্যের বেশি দিন (quantity)');
    return { productUuid, variantUuid, quantity, note: optionalText(raw.note, 500, 'পণ্যের নোট') };
  });
  const neededBy = String(body.needed_by ?? '').trim() || null;
  if (neededBy && !isRealDate(neededBy)) throw bad('কবে দরকার তারিখটি সঠিক নয় (needed_by)');
  return {
    warehouseUuid: optionalUuid(body.warehouse_uuid, 'গুদাম (warehouse_uuid)'),
    neededBy,
    note: optionalText(body.note, 1000, 'নোট'),
    items,
  };
}

/** pending → approved | rejected | cancelled. "converted" happens only by making the order. */
const DECISIONS = ['approved', 'rejected', 'cancelled'];
function checkDecision(current, next) {
  if (current !== 'pending') throw fail(409, 'এই চাহিদাপত্রে আগেই সিদ্ধান্ত হয়েছে');
  if (!DECISIONS.includes(next)) throw bad('সিদ্ধান্ত অবৈধ (status)');
}

/**
 * What arrived on one delivery. Lines with nothing good and nothing rejected are dropped; at least
 * one line must remain. Rejected goods are recorded and never enter stock.
 */
function planReceipt(items, details = {}, { today }) {
  const lines = linesOf(items).map((raw = {}) => ({
    productUuid: raw.product_uuid,
    variantUuid: raw.variant_uuid || null,
    received: quantityOf(raw.received_quantity, 'গৃহীত পরিমাণ (received_quantity)'),
    rejected: quantityOf(raw.rejected_quantity, 'বাতিল পরিমাণ (rejected_quantity)'),
    reason: optionalText(raw.reject_reason, 500, 'বাতিলের কারণ'),
  })).filter((l) => l.received > 0 || l.rejected > 0);
  if (!lines.length) throw bad('গ্রহণ বা বাতিল করা পরিমাণ দিন (quantity)');

  const receivedDate = String(details.received_date ?? '').trim() || today;
  if (!isRealDate(receivedDate)) throw bad('গ্রহণের তারিখ অবৈধ (received_date)');
  if (receivedDate > today) throw bad('ভবিষ্যতের তারিখে পণ্য গ্রহণ লেখা যায় না (received_date)');

  return {
    receivedDate,
    challanNumber: optionalText(details.challan_number, 100, 'চালান নম্বর'),
    note: optionalText(details.note, 1000, 'নোট'),
    lines,
  };
}

module.exports = { planRequisition, checkDecision, planReceipt, optionalText };

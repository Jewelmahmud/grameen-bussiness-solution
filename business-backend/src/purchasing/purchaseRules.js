/**
 * Purchasing rules that keep stock and money honest (S3). Pure functions, no database:
 * the server works out the amounts, refuses status changes that stock would not back up,
 * and limits a return to what actually arrived.
 */
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });
const num = (v) => (v === undefined || v === null || v === '' ? 0 : Number(v));

/**
 * Totals of a purchase order from its lines. Anything the client sends about subtotal, tax or
 * total is ignored; only the lines, an order discount, shipping, other cost and the paid amount count.
 */
function computePurchaseTotals({ items, discountAmount = 0, shippingCost = 0, otherCost = 0, paidAmount = 0 }) {
  const lines = (items || []).map((raw, index) => {
    const quantity = Number(raw.quantity);
    const unitCost = Number(raw.unit_cost);
    const discountPct = num(raw.discount_percentage);
    const taxPct = num(raw.tax_percentage);
    if (!Number.isFinite(quantity) || quantity <= 0) throw bad(`items[${index}].quantity অবৈধ (quantity)`);
    if (!Number.isFinite(unitCost) || unitCost < 0) throw bad(`items[${index}].unit_cost অবৈধ (cost)`);
    if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) throw bad(`items[${index}] ছাড় অবৈধ (discount)`);
    if (!Number.isFinite(taxPct) || taxPct < 0 || taxPct > 100) throw bad(`items[${index}] কর অবৈধ (tax)`);
    const subtotal = round2(quantity * unitCost * (1 - discountPct / 100));
    const total = round2(subtotal * (1 + taxPct / 100));
    return { quantity, unitCost, discountPct, taxPct, subtotal, total, taxAmount: round2(total - subtotal) };
  });

  const discount = num(discountAmount);
  const shipping = num(shippingCost);
  const other = num(otherCost);
  const paid = num(paidAmount);
  [['ছাড় (discount)', discount], ['শিপিং (shipping)', shipping], ['অন্যান্য খরচ (other cost)', other], ['পরিশোধ (paid)', paid]]
    .forEach(([label, v]) => { if (!Number.isFinite(v) || v < 0) throw bad(`${label} অবৈধ`); });

  const subtotal = round2(lines.reduce((s, l) => s + l.subtotal, 0));
  const taxAmount = round2(lines.reduce((s, l) => s + l.taxAmount, 0));
  if (discount > subtotal + taxAmount + 0.005) throw bad('ছাড় অর্ডারের চেয়ে বেশি (discount)');
  const total = round2(subtotal + taxAmount - discount + shipping + other);
  if (paid > total + 0.005) throw bad('পরিশোধ মোটের চেয়ে বেশি (paid)');

  const paymentStatus = paid <= 0 ? 'unpaid' : (paid + 0.005 >= total ? 'paid' : 'partial');
  return { lines, subtotal, taxAmount, discountAmount: discount, shippingCost: shipping, otherCost: other, total, paidAmount: paid, paymentStatus };
}

/** Payment methods finance.payment_method_type allows, with the name given to each tenant's default method. */
const PAYMENT_METHODS = Object.freeze({
  cash: 'নগদ',
  mobile_banking: 'মোবাইল ব্যাংকিং',
  bank_transfer: 'ব্যাংক ট্রান্সফার',
  cheque: 'চেক',
  card: 'কার্ড',
});

/** What we still owe for an order: total, less paid, goods sent back and debit notes (never below zero). */
function payableOf(po, returnedAmount = 0, debitedAmount = 0) {
  return Math.max(0, round2(Number(po.total_amount) - Number(po.paid_amount) - Number(returnedAmount) - Number(debitedAmount)));
}

/**
 * A payment to the supplier against an order: positive, no more than is still owed, a known method,
 * and not on a cancelled order. Works out the order's new paid amount and payment status.
 */
function planPayment({ po, returnedAmount = 0, debitedAmount = 0, cap = null, amount, method }) {
  if (!Object.prototype.hasOwnProperty.call(PAYMENT_METHODS, method)) throw bad('পেমেন্ট পদ্ধতি অবৈধ (payment method)');
  if (po.status === 'cancelled') throw bad('বাতিল ক্রয় আদেশে পেমেন্ট করা যাবে না');
  const paying = Number(amount);
  if (!Number.isFinite(paying) || paying <= 0) throw bad('পরিমাণ ইতিবাচক সংখ্যা হতে হবে (amount)');
  const onOrder = payableOf(po, returnedAmount, debitedAmount);
  // `cap`: what the supplier is owed in all, when a debit note without an order lowered it.
  const payable = cap === null ? onOrder : Math.min(onOrder, cap);
  if (paying > payable + 0.005) throw bad(`পরিশোধ বাকির চেয়ে বেশি (more than owed): বাকি ${payable}`);
  const newPaid = round2(Number(po.paid_amount) + paying);
  const left = round2(Number(po.total_amount) - Number(returnedAmount) - Number(debitedAmount) - newPaid);
  return { amount: round2(paying), method, newPaid, paymentStatus: left <= 0.005 ? 'paid' : 'partial' };
}

const NEXT = { pending: ['approved', 'cancelled'], approved: ['cancelled'], partial: ['cancelled'] };

/**
 * May an order go from `current` to `next` by hand? "received" and "partial" come only from receiving
 * goods (stock moves with them), and an order that already took goods in cannot be cancelled.
 */
function checkStatusChange(current, next, { receivedAny = false, paidAny = false, debitNoted = false } = {}) {
  if (next === 'received' || next === 'partial') {
    return { ok: false, message: 'গৃহীত/আংশিক স্ট্যাটাস শুধু পণ্য গ্রহণ করলে হয় (set by receiving goods)' };
  }
  if (current === next) return { ok: false, message: 'ক্রয় আদেশ ইতিমধ্যে এই স্ট্যাটাসে আছে' };
  if (!(NEXT[current] || []).includes(next)) {
    return { ok: false, message: `স্ট্যাটাস ${current} থেকে ${next} করা যায় না` };
  }
  if (next === 'cancelled' && receivedAny) {
    return { ok: false, message: 'পণ্য গ্রহণ হয়ে গেছে, ক্রয় আদেশ বাতিল করা যাবে না (goods already received)' };
  }
  if (next === 'cancelled' && paidAny) {
    return { ok: false, message: 'এই ক্রয় আদেশে পেমেন্ট হয়ে গেছে, বাতিল করা যাবে না (payments exist)' };
  }
  if (next === 'cancelled' && debitNoted) {
    return { ok: false, message: 'এই ক্রয় আদেশে ডেবিট নোট আছে; আগে সেটি বাতিল করুন (debit note exists)' };
  }
  return { ok: true };
}

/** An order may be changed only while pending with nothing received, paid or credited against it. */
function checkOrderEdit({ status, receivedAny = false, paidAny = false, advanceApplied = false, debitNoted = false }) {
  const no = (message) => ({ ok: false, message });
  if (status !== 'pending') return no('শুধু অপেক্ষমাণ ক্রয় আদেশ বদলানো যায়');
  if (receivedAny) return no('পণ্য গ্রহণ হয়ে গেছে, ক্রয় আদেশ বদলানো যাবে না');
  if (paidAny) return no('পেমেন্ট হয়ে গেছে, ক্রয় আদেশ বদলানো যাবে না');
  if (advanceApplied) return no('অগ্রিম সমন্বয় হয়ে গেছে, ক্রয় আদেশ বদলানো যাবে না');
  if (debitNoted) return no('ডেবিট নোট আছে, ক্রয় আদেশ বদলানো যাবে না');
  return { ok: true };
}

const keyOf = (productUuid, variantUuid) => `${productUuid}|${variantUuid || ''}`;

/**
 * Lines of a return to a supplier, checked against the order: every product must be on it, and the
 * quantity may not exceed what was received minus what was already returned. Each line is valued at
 * the order's own cost, whatever cost the client sent.
 */
function planReturn({ poItems, returned = [], items }) {
  if (!Array.isArray(items) || items.length === 0) throw bad('কমপক্ষে একটি পণ্য প্রয়োজন');
  const onOrder = new Map(poItems.map((i) => [keyOf(i.product_uuid, i.variant_uuid), i]));
  const already = new Map(returned.map((r) => [keyOf(r.product_uuid, r.variant_uuid), Number(r.returned)]));

  const asked = new Map();
  const lines = items.map((raw, index) => {
    const quantity = Number(raw.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) throw bad(`items[${index}].quantity অবৈধ (quantity)`);
    const key = keyOf(raw.product_uuid, raw.variant_uuid);
    const poItem = onOrder.get(key);
    if (!poItem) throw bad(`items[${index}]: পণ্যটি এই ক্রয় আদেশে নেই (not on the order)`);
    asked.set(key, (asked.get(key) || 0) + quantity);
    const unitCost = Number(poItem.unit_cost);
    return {
      product_uuid: raw.product_uuid,
      variant_uuid: raw.variant_uuid || null,
      quantity,
      unit_cost: unitCost,
      subtotal: round2(quantity * unitCost),
      reason: raw.reason ? String(raw.reason) : null,
    };
  });

  for (const [key, quantity] of asked) {
    const poItem = onOrder.get(key);
    const left = Number(poItem.received_quantity) - (already.get(key) || 0);
    if (quantity > left + 1e-9) {
      throw bad(`ফেরত গৃহীত পণ্যের চেয়ে বেশি (more than received): ফেরত দেওয়া যায় ${left}`);
    }
  }
  return lines;
}

module.exports = { computePurchaseTotals, checkStatusChange, checkOrderEdit, planReturn, planPayment, payableOf, PAYMENT_METHODS, round2 };

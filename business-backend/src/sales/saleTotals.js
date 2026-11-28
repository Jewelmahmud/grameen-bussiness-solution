/**
 * Sale amounts are decided by the server from the items. A client (web POS, desktop POS, mobile)
 * may send its own subtotal/total, but they are only checked against the server's numbers; a
 * mismatch is rejected instead of being saved. Who may change a price or give a discount
 * is a separate permission rule (staff roles, S4).
 */
const TOLERANCE = 0.01; // one paisa of rounding between clients

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });
const sent = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));

/**
 * @param {Object} p
 * @param {Array<{subtotal:number, discount:number, total:number}>} p.items - normalized lines
 * @param {number} [p.discountAmount] - order-level discount
 * @param {number} [p.taxAmount]
 * @param {number|null} [p.subtotal] - client's claim, checked only
 * @param {number|null} [p.totalAmount] - client's claim, checked only
 * @returns {{subtotal:number, total:number}}
 */
function computeTotals({ items, discountAmount = 0, taxAmount = 0, subtotal = null, totalAmount = null }) {
  const discount = Number(discountAmount || 0);
  const tax = Number(taxAmount || 0);
  if (!Number.isFinite(discount) || discount < 0) throw bad('ডিসকাউন্ট অবৈধ (discount)');
  if (!Number.isFinite(tax) || tax < 0) throw bad('ট্যাক্স অবৈধ (tax)');

  const serverSubtotal = round2(items.reduce((sum, i) => sum + i.subtotal, 0));
  const afterLines = round2(items.reduce((sum, i) => sum + i.total, 0));
  if (discount > afterLines + TOLERANCE) throw bad('ডিসকাউন্ট বিক্রয়ের চেয়ে বেশি (discount)');

  const serverTotal = round2(afterLines - discount + tax);

  if (sent(subtotal) && Math.abs(Number(subtotal) - serverSubtotal) > TOLERANCE) {
    throw bad(`সাবটোটাল মিলছে না (subtotal): সার্ভারে ${serverSubtotal}`);
  }
  if (sent(totalAmount) && Math.abs(Number(totalAmount) - serverTotal) > TOLERANCE) {
    throw bad(`মোট টাকা মিলছে না (total): সার্ভারে ${serverTotal}`);
  }
  return { subtotal: serverSubtotal, total: serverTotal };
}

module.exports = { computeTotals, round2, TOLERANCE };

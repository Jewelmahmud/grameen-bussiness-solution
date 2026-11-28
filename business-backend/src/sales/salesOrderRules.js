/**
 * Pure rules of sales orders. A delivery becomes a sale for exactly the delivered quantities; the
 * discount and tax of the order follow the goods, so the sales of all deliveries add up to the order.
 */
const { planPartialDelivery } = require('./salesDocRules');
const { round2 } = require('./saleTotals');

const num = (v) => Number(v || 0);
const round3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;

/**
 * What the order's lines are worth after `takenByLine` units of each: net of line discounts,
 * and the quantity itself (used when an order is worth nothing).
 */
function progress(lines, takenByLine) {
  return lines.reduce((acc, line, i) => {
    const taken = takenByLine[i];
    const share = num(line.quantity) ? taken / num(line.quantity) : 0;
    const discount = round2(num(line.discount_amount) * share);
    const gross = round2(taken * num(line.unit_price));
    return { net: round2(acc.net + gross - discount), quantity: acc.quantity + taken };
  }, { net: 0, quantity: 0 });
}

/** Delivered units spread over the lines of each product, first line first. */
function spread(lines, byProduct) {
  const left = { ...byProduct };
  return lines.map((line) => {
    const key = String(line.product_uuid);
    const take = Math.min(num(line.quantity), num(left[key]));
    left[key] = round3(num(left[key]) - take);
    return take;
  });
}

/** Gives each line of a product its own slice of the serial numbers entered for the product. */
function withSerials(items, serialsByProduct = {}) {
  const used = {};
  return items.map((item) => {
    const all = serialsByProduct?.[item.productId];
    if (!Array.isArray(all)) return item;
    const from = used[item.productId] || 0;
    used[item.productId] = from + item.quantity;
    return { ...item, serials: all.slice(from, from + item.quantity) };
  });
}

/**
 * @param {Object} p
 * @param {Object} p.order      the sales order: discount_amount, tax_amount
 * @param {Array}  p.lines      product_uuid, product_name, quantity, unit_price, discount_amount
 * @param {Object} p.delivered  product_uuid -> units already delivered
 * @param {Array}  p.requested  [{ product_uuid, quantity, serials? }]
 * @returns {{items, challanItems, discountAmount, taxAmount, total, complete}}
 */
function planOrderDelivery({ order = {}, lines = [], delivered = {}, requested = [] } = {}) {
  const challanItems = planPartialDelivery({ orderedItems: lines, alreadyDelivered: delivered, requestedItems: requested });

  const before = spread(lines, delivered);
  const cumulative = { ...delivered };
  for (const item of challanItems) cumulative[item.product_uuid] = round3(num(cumulative[item.product_uuid]) + item.quantity);
  const after = spread(lines, cumulative);

  const items = [];
  let lineSum = 0;
  lines.forEach((line, i) => {
    const quantity = round3(after[i] - before[i]);
    if (quantity <= 0) return;
    const price = num(line.unit_price);
    const share = (taken) => round2(num(line.discount_amount) * (taken / num(line.quantity)));
    const discount = Math.max(0, round2(share(after[i]) - share(before[i])));
    lineSum = round2(lineSum + round2(quantity * price) - discount);
    items.push({ productId: String(line.product_uuid), quantity, unitPrice: price, discount });
  });

  const was = progress(lines, before);
  const now = progress(lines, after);
  const full = progress(lines, lines.map((l) => num(l.quantity)));
  const part = (p) => {
    if (full.net > 0) return p.net / full.net;
    return full.quantity ? p.quantity / full.quantity : 1;
  };
  const shareOf = (amount) => round2(round2(num(amount) * part(now)) - round2(num(amount) * part(was)));
  let discountAmount = shareOf(order.discount_amount);
  let taxAmount = shareOf(order.tax_amount);

  // This delivery is worth what the order is worth up to now, less what it was worth before: rounding
  // never adds up to more or less than the order.
  const target = round2(now.net - was.net - discountAmount + taxAmount);
  const gap = round2(target - (lineSum - discountAmount + taxAmount));
  if (gap > 0) taxAmount = round2(taxAmount + gap);
  if (gap < 0) discountAmount = round2(discountAmount - gap);

  const serials = Object.fromEntries(requested.filter((r) => Array.isArray(r.serials)).map((r) => [String(r.product_uuid), r.serials]));
  return {
    items: withSerials(items, serials),
    challanItems,
    discountAmount,
    taxAmount,
    total: target,
    complete: lines.every((l, i) => after[i] >= num(l.quantity) - 1e-9),
  };
}

function deliveryState(status, ordered, delivered) {
  if (status === 'cancelled') return 'cancelled';
  if (status === 'confirmed' || (ordered > 0 && delivered >= ordered)) return 'delivered';
  return delivered > 0 ? 'partial' : 'open';
}

module.exports = { planOrderDelivery, deliveryState, withSerials, round3 };

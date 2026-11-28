/** Pure helpers for sales documents (quotation, proforma, sales order, challan). The server works out amounts. */

export const EMPTY_LINE = { productId: '', quantity: '', price: '' };

export const filledLines = (lines = []) => lines.filter((l) => l.productId && Number(l.quantity) > 0);

/** What the dialog sends: filled lines, the chosen parties, discount and note. */
export function buildDocumentPayload({ customerUuid, salespersonUuid, lines, discount, note }) {
  const payload = {
    items: filledLines(lines).map((l) => ({
      product_uuid: l.productId, quantity: Number(l.quantity), unit_price: Number(l.price || 0),
    })),
    discount_amount: Math.max(0, Number(discount) || 0),
  };
  if (customerUuid) payload.customer_uuid = customerUuid;
  if (salespersonUuid) payload.salesperson_uuid = salespersonUuid;
  if (String(note || '').trim()) payload.notes = String(note).trim();
  return payload;
}

/** Shown while typing; the saved total is the server's. */
export function previewTotal(lines, discount) {
  const sum = filledLines(lines).reduce((s, l) => s + Number(l.quantity) * Number(l.price || 0), 0);
  return Math.max(0, sum - (Number(discount) || 0));
}

/** Printable A4 version of a document loaded with its lines (GET /sales/:uuid). */
export function documentPrintOptions(title, order = {}) {
  const rows = (order.items || []).map((i) => [
    i.product_name || '', Number(i.quantity), Number(i.unit_price), Number(i.total),
  ]);
  if (Number(order.discount_amount) > 0) rows.push(['ছাড়', '', '', Number(order.discount_amount)]);
  if (Number(order.tax_amount) > 0) rows.push(['ভ্যাট/কর', '', '', Number(order.tax_amount)]);
  rows.push(['সর্বমোট', '', '', Number(order.total_amount)]);
  const subtitle = [
    order.order_date ? `তারিখ: ${String(order.order_date).slice(0, 10)}` : '',
    order.customer_name ? `ক্রেতা: ${order.customer_name}${order.customer_phone ? ` (${order.customer_phone})` : ''}` : '',
    order.salesperson_name ? `বিক্রয়কর্মী: ${order.salesperson_name}` : '',
  ].filter(Boolean).join(' · ');
  return { title: `${title} ${order.order_number || ''}`.trim(), subtitle, headers: ['পণ্য', 'পরিমাণ', 'দর', 'মোট'], rows };
}

/** A challan lists goods and quantities only: no prices. */
export function challanPrintOptions(order = {}, challan = {}) {
  const subtitle = [
    order.order_number ? `অর্ডার: ${order.order_number}` : '',
    challan.delivery_date ? `তারিখ: ${challan.delivery_date}` : '',
    challan.driver_name ? `চালক: ${challan.driver_name}` : '',
    challan.vehicle_number ? `গাড়ি: ${challan.vehicle_number}` : '',
    challan.delivery_address ? `ঠিকানা: ${challan.delivery_address}` : '',
  ].filter(Boolean).join(' · ');
  return {
    title: `ডেলিভারি চালান ${challan.challan_number || ''}`.trim(),
    subtitle,
    headers: ['পণ্য', 'পরিমাণ'],
    rows: (challan.items || []).map((i) => [i.product_name, Number(i.quantity)]),
  };
}

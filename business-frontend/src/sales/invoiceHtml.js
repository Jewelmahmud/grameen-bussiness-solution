/**
 * The A4 sales invoice: the business's own name and texts, the sale's lines and the server's amounts.
 * Printed (or saved as PDF) through the browser.
 */
import { escapeHtml, PAYMENT_LABELS } from '../pos/thermalReceipt';
import { formatDate, formatMoney, formatNumber, localDigits } from '../utils/format';

const first = (...values) => values.map((v) => String(v ?? '').trim()).find(Boolean) || '';

/** Header, footer and terms: the business's invoice settings, else the account's receipt texts. */
export function invoiceTexts(businessSettings, tenantSettings) {
  const s = businessSettings?.settings || {};
  return {
    header: first(s.invoice_header, tenantSettings?.receipt_header),
    footer: first(s.invoice_footer, tenantSettings?.receipt_footer),
    terms: first(s.invoice_terms),
  };
}

export const businessTitle = (business) => first(
  business?.business_name_bn, business?.business_name, business?.business_name_en, business?.name,
) || 'গ্রামীণ বিজনেস';

/** A JSON object the sale kept in its notes behind a tag such as `[customer]`. */
function noted(notes, tag) {
  const found = new RegExp(`\\[${tag}\\] (\\{.*\\})`).exec(String(notes || ''));
  if (!found) return null;
  try {
    return JSON.parse(found[1]);
  } catch {
    return null;
  }
}

/** The customer account's name and phone, else the walk-in name saved with the sale. */
export function saleCustomer(order = {}) {
  if (order.customer_name) return { name: order.customer_name, phone: order.customer_phone || '' };
  const walkIn = noted(order.notes, 'customer');
  return { name: walkIn?.name || '', phone: order.customer_phone || walkIn?.phone || '' };
}

export const paymentLabel = (method) => PAYMENT_LABELS[method] || method || '';

const amount = (value) => formatMoney(value, { decimals: 2 });

export function buildInvoiceHtml(order = {}, business = null, texts = {}) {
  const e = escapeHtml;
  const customer = saleCustomer(order);
  const items = order.items || [];
  const itemDiscounts = items.some((i) => Number(i.discount_amount) > 0);
  const contact = [
    business?.address,
    business?.phone && `ফোন: ${business.phone}`,
    business?.email && `ইমেইল: ${business.email}`,
    business?.bin_number && `BIN: ${business.bin_number}`,
    business?.tin_number && `TIN: ${business.tin_number}`,
  ].filter(Boolean).map((line) => `<div>${e(line)}</div>`).join('');

  const meta = (rows) => rows.filter(([, v]) => v)
    .map(([label, v]) => `<tr><th>${e(label)}</th><td>${e(v)}</td></tr>`).join('');

  const rows = items.map((i, n) => `<tr><td>${e(formatNumber(n + 1))}</td><td>${e(i.product_name || '')}</td>
    <td class="n">${e(formatNumber(i.quantity))}</td><td class="n">${e(amount(i.unit_price))}</td>
    ${itemDiscounts ? `<td class="n">${e(amount(i.discount_amount))}</td>` : ''}
    <td class="n">${e(amount(i.total))}</td></tr>`).join('');

  const total = (label, value, cls = '') => `<tr class="${cls}"><th>${e(label)}</th><td class="n">${e(amount(value))}</td></tr>`;
  const subtotal = order.subtotal ?? order.total_amount;
  const split = noted(order.notes, 'split')?.payments || [];
  const splitRows = split.map((p) => total(paymentLabel(p.method), p.amount, 'sub')).join('');

  const block = (text, cls) => (text ? `<div class="${cls}">${e(text)}</div>` : '');

  return `<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><title>${e(order.order_number || '')}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Noto Sans Bengali', 'SolaimanLipi', Arial, sans-serif; margin: 0 auto; padding: 16px; max-width: 182mm; color: #111; font-size: 13px; }
  .head { text-align: center; border-bottom: 2px solid #111; padding-bottom: 8px; }
  h1 { font-size: 22px; margin: 0 0 4px; } h2 { font-size: 15px; text-align: center; margin: 12px 0; }
  .note { white-space: pre-line; }
  .cancelled { color: #b00020; border: 2px solid #b00020; text-align: center; font-weight: 700; padding: 4px; margin-top: 8px; }
  table { border-collapse: collapse; }
  .parties { display: flex; justify-content: space-between; gap: 24px; margin-bottom: 12px; }
  .parties th { text-align: left; padding: 1px 12px 1px 0; font-weight: 600; } .parties td { padding: 1px 0; }
  .lines { width: 100%; } .lines th, .lines td { border: 1px solid #555; padding: 6px; text-align: left; vertical-align: top; }
  .lines thead th { background: #f1f1f1; }
  .n { text-align: right !important; white-space: nowrap; }
  .totals { margin: 12px 0 0 auto; min-width: 45%; } .totals th { text-align: left; padding: 3px 16px 3px 0; font-weight: 500; }
  .totals .grand th, .totals .grand td { border-top: 2px solid #111; font-weight: 700; font-size: 15px; }
  .totals .sub th, .totals .sub td { color: #444; font-size: 12px; }
  .terms { margin-top: 20px; border-top: 1px solid #999; padding-top: 6px; }
  .sign { display: flex; justify-content: space-between; margin-top: 56px; }
  .sign div { border-top: 1px solid #444; padding-top: 4px; width: 180px; text-align: center; }
  .foot { margin-top: 18px; text-align: center; }
  @media print { body { padding: 0; } }
</style></head><body>
  <div class="head"><h1>${e(businessTitle(business))}</h1>${contact}${block(texts.header, 'note')}</div>
  <h2>বিক্রয় ইনভয়েস</h2>
  ${order.status === 'cancelled' ? '<div class="cancelled">বাতিল</div>' : ''}
  <div class="parties">
    <table>${meta([['ক্রেতা', customer.name || 'ওয়াক-ইন'], ['ফোন', customer.phone]])}</table>
    <table>${meta([
    ['ইনভয়েস নং', order.order_number],
    ['তারিখ', formatDate(order.order_date || order.created_at)],
    ['পরিশোধের তারিখ', formatDate(order.due_date)],
    ['বিক্রয়কর্মী', order.salesperson_name],
    ['পেমেন্ট', paymentLabel(order.payment_method)],
  ])}</table>
  </div>
  <table class="lines"><thead><tr><th>${e(localDigits('#'))}</th><th>পণ্য</th><th class="n">পরিমাণ</th><th class="n">দর</th>
    ${itemDiscounts ? '<th class="n">ছাড়</th>' : ''}<th class="n">মোট</th></tr></thead><tbody>${rows}</tbody></table>
  <table class="totals">
    ${total('উপ-মোট', subtotal)}
    ${Number(order.discount_amount) > 0 ? total('ছাড়', order.discount_amount) : ''}
    ${Number(order.tax_amount) > 0 ? total('ভ্যাট/কর', order.tax_amount) : ''}
    ${Number(order.shipping_cost) > 0 ? total('পরিবহন', order.shipping_cost) : ''}
    ${total('সর্বমোট', order.total_amount, 'grand')}
    ${total('বিক্রয়ের সময় পরিশোধিত', order.paid_amount)}
    ${splitRows}
    ${total('বিক্রয়ের সময় বাকি', order.due_amount)}
  </table>
  ${block(texts.terms, 'terms note')}
  <div class="sign"><div>ক্রেতার স্বাক্ষর</div><div>বিক্রেতার স্বাক্ষর</div></div>
  ${block(texts.footer, 'foot note')}
</body></html>`;
}

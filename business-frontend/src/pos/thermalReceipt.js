/**
 * Pure thermal receipt layout builder (80mm / 58mm) and browser print helper for Web POS.
 */
import { SPLIT_METHODS } from './splitPayment';
import { formatDate, formatMoney, formatTime } from '../utils/format';

export const RECEIPT_PROFILES = {
  '80mm': { id: '80mm', label: '৮০ মিমি (স্ট্যান্ডার্ড)', widthMm: 80, contentMm: 72, fontSizePx: 12 },
  '58mm': { id: '58mm', label: '৫৮ মিমি (মিনি)', widthMm: 58, contentMm: 50, fontSizePx: 10 },
};

export const PAYMENT_LABELS = {
  cash: 'নগদ (Cash)',
  card: 'কার্ড (Card)',
  mobile: 'মোবাইল ব্যাংকিং',
  mobile_banking: 'মোবাইল ব্যাংকিং',
  bank: 'ব্যাংক ট্রান্সফার',
  bank_transfer: 'ব্যাংক ট্রান্সফার',
  credit: 'বাকি',
  halkhata: 'বাকি (হালখাতা)',
  split: 'একাধিক পেমেন্ট (Split)',
};

const SPLIT_LABEL_MAP = SPLIT_METHODS.reduce((acc, m) => {
  acc[m.value] = m.label;
  return acc;
}, {});

const storageKey = (businessId) => `gb_pos_receipt_profile_${businessId || 'default'}`;

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getStoredReceiptProfile(businessId) {
  try {
    const val = localStorage.getItem(storageKey(businessId));
    return val && RECEIPT_PROFILES[val] ? val : '80mm';
  } catch {
    return '80mm';
  }
}

export function saveReceiptProfile(businessId, profileId) {
  const safe = RECEIPT_PROFILES[profileId] ? profileId : '80mm';
  try {
    localStorage.setItem(storageKey(businessId), safe);
  } catch {
    // ignore storage quota errors
  }
  return safe;
}

const money = (n) => formatMoney(n, { decimals: 2 });

function formatDateTime(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return `${formatDate(d)} ${formatTime(d)}`;
}

export function buildReceiptData({
  order = {},
  cart = [],
  discountAmount = 0,
  paymentMethod = 'cash',
  splitTenders = [],
  serials = {},
  customer = null,
  business = null,
  cashierName = '',
  printedAt = null,
  texts = null,
  taxAmount = 0,
} = {}) {
  const items = (cart || []).map((item) => {
    const qty = Number(item.quantity || 0);
    const price = Number(item.price || 0);
    const lineSerials = Array.isArray(serials?.[item.id])
      ? serials[item.id].filter(Boolean)
      : [];
    return {
      id: item.id,
      name: item.name || '',
      sku: item.sku || '',
      quantity: qty,
      price,
      lineTotal: Number((qty * price).toFixed(2)),
      serials: lineSerials,
    };
  });

  const subtotal = Number(items.reduce((s, it) => s + it.lineTotal, 0).toFixed(2));
  const discount = Number(Math.max(0, Number(discountAmount || 0)).toFixed(2));
  const tax = Number(Math.max(0, Number(taxAmount || 0)).toFixed(2));
  const computedTotal = Number(Math.max(0, subtotal - discount + tax).toFixed(2));
  const serverTotal = order && order.total_amount !== undefined && order.total_amount !== null
    ? Number(order.total_amount)
    : null;
  const total = Number.isFinite(serverTotal) ? serverTotal : computedTotal;

  const splitBreakdown = paymentMethod === 'split'
    ? (splitTenders || [])
      .filter((t) => Number(t.amount) > 0)
      .map((t) => ({
        method: t.method,
        label: SPLIT_LABEL_MAP[t.method] || PAYMENT_LABELS[t.method] || t.method,
        amount: Number(t.amount),
      }))
    : [];

  return {
    orderNumber: order?.order_number || order?.invoice_number || 'POS-RECEIPT',
    createdAt: formatDateTime(printedAt || order?.created_at),
    businessName: business?.business_name_bn || business?.business_name || business?.business_name_en || business?.name
      || 'গ্রামীণ বিজনেস',
    businessAddress: business?.address || '',
    businessPhone: business?.phone || business?.contact_phone || '',
    businessBin: business?.bin_number || business?.tax_id || '',
    cashierName: cashierName || '',
    customerName: customer?.name || '',
    customerPhone: customer?.phone || '',
    paymentMethod,
    paymentLabel: PAYMENT_LABELS[paymentMethod] || paymentMethod,
    splitBreakdown,
    items,
    subtotal,
    discount,
    tax,
    total,
    headerNote: texts?.header || '',
    footerNote: texts?.footer || 'ধন্যবাদ! আবার আসবেন।',
  };
}

export function buildThermalReceiptHtml(receipt, profileId = '80mm') {
  const profile = RECEIPT_PROFILES[profileId] || RECEIPT_PROFILES['80mm'];
  const itemsHtml = (receipt.items || []).map((item) => {
    const serialsHtml = item.serials && item.serials.length > 0
      ? `<div class="serial">S/N: ${escapeHtml(item.serials.join(', '))}</div>`
      : '';
    return `
      <tr>
        <td class="col-item">
          <div class="item-name">${escapeHtml(item.name)}</div>
          <div class="item-meta">${escapeHtml(item.quantity)} × ${escapeHtml(money(item.price))}</div>
          ${serialsHtml}
        </td>
        <td class="col-amt">${escapeHtml(money(item.lineTotal))}</td>
      </tr>`;
  }).join('');

  const splitHtml = receipt.splitBreakdown && receipt.splitBreakdown.length > 0
    ? `<div class="split-box">${receipt.splitBreakdown.map((s) => (
      `<div class="row"><span>${escapeHtml(s.label)}</span><span>${escapeHtml(money(s.amount))}</span></div>`
    )).join('')}</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(receipt.orderNumber)}</title>
  <style>
    @page { size: ${profile.widthMm}mm auto; margin: 0; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 3mm 4mm;
      width: ${profile.widthMm}mm;
      font-family: 'Noto Sans Bengali', 'SolaimanLipi', 'Courier New', monospace;
      font-size: ${profile.fontSizePx}px;
      line-height: 1.35;
      color: #000;
      background: #fff;
    }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .shop-name { font-size: ${profile.fontSizePx + 3}px; font-weight: 700; margin-bottom: 2px; }
    .muted { font-size: ${Math.max(9, profile.fontSizePx - 1)}px; }
    .sep { border-top: 1px dashed #000; margin: 5px 0; }
    .row { display: flex; justify-content: space-between; gap: 4px; }
    table { width: 100%; border-collapse: collapse; }
    td { vertical-align: top; padding: 2px 0; }
    .col-amt { text-align: right; white-space: nowrap; }
    .item-name { font-weight: 600; word-break: break-word; }
    .item-meta, .serial { font-size: ${Math.max(8, profile.fontSizePx - 2)}px; color: #222; }
    .total-row { font-size: ${profile.fontSizePx + 2}px; font-weight: 700; margin-top: 2px; }
    .split-box { margin-top: 3px; padding-left: 6px; font-size: ${Math.max(9, profile.fontSizePx - 1)}px; }
    .footer { margin-top: 8px; text-align: center; font-size: ${Math.max(9, profile.fontSizePx - 1)}px; }
    .note, .footer { white-space: pre-line; }
  </style>
</head>
<body>
  <div class="center">
    <div class="shop-name">${escapeHtml(receipt.businessName)}</div>
    ${receipt.businessAddress ? `<div class="muted">${escapeHtml(receipt.businessAddress)}</div>` : ''}
    ${receipt.businessPhone ? `<div class="muted">ফোন: ${escapeHtml(receipt.businessPhone)}</div>` : ''}
    ${receipt.businessBin ? `<div class="muted">BIN: ${escapeHtml(receipt.businessBin)}</div>` : ''}
    ${receipt.headerNote ? `<div class="muted note">${escapeHtml(receipt.headerNote)}</div>` : ''}
  </div>
  <div class="sep"></div>
  <div class="row"><span>রসিদ নং:</span><span class="bold">${escapeHtml(receipt.orderNumber)}</span></div>
  ${receipt.createdAt ? `<div class="row"><span>তারিখ:</span><span>${escapeHtml(receipt.createdAt)}</span></div>` : ''}
  ${receipt.cashierName ? `<div class="row"><span>ক্যাশিয়ার:</span><span>${escapeHtml(receipt.cashierName)}</span></div>` : ''}
  ${receipt.customerName ? `<div class="row"><span>গ্রাহক:</span><span>${escapeHtml(receipt.customerName)}${receipt.customerPhone ? ` (${escapeHtml(receipt.customerPhone)})` : ''}</span></div>` : ''}
  <div class="sep"></div>
  <table>
    <tbody>
      ${itemsHtml}
    </tbody>
  </table>
  <div class="sep"></div>
  <div class="row"><span>উপ-মোট:</span><span>${escapeHtml(money(receipt.subtotal))}</span></div>
  ${receipt.discount > 0 ? `<div class="row"><span>ছাড়:</span><span>-${escapeHtml(money(receipt.discount))}</span></div>` : ''}
  ${receipt.tax > 0 ? `<div class="row"><span>ভ্যাট/কর:</span><span>${escapeHtml(money(receipt.tax))}</span></div>` : ''}
  <div class="row total-row"><span>সর্বমোট:</span><span>${escapeHtml(money(receipt.total))}</span></div>
  <div class="sep"></div>
  <div class="row"><span>পেমেন্ট:</span><span class="bold">${escapeHtml(receipt.paymentLabel)}</span></div>
  ${splitHtml}
  <div class="sep"></div>
  <div class="footer">${escapeHtml(receipt.footerNote)}</div>
</body>
</html>`;
}

export function printHtmlDocument(html, winFactory) {
  const openWin = winFactory || (() => window.open('', '_blank', 'width=420,height=640'));
  const win = openWin();
  if (win && win.document) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    if (typeof win.focus === 'function') win.focus();
    if (typeof win.print === 'function') win.print();
    return true;
  }
  // Hidden iframe fallback if browser popup blocker refuses window.open
  if (typeof document === 'undefined') return false;
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return false;
  }
  doc.open();
  doc.write(html);
  doc.close();
  iframe.contentWindow.focus();
  iframe.contentWindow.print();
  setTimeout(() => {
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
  }, 1000);
  return true;
}

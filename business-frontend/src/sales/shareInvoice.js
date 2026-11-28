/**
 * Sharing a sale: a short text the shop sends from this device's WhatsApp or SMS app.
 * No file and no link to the invoice is sent.
 */
import { formatDate, formatMoney } from '../utils/format';
import { businessTitle, saleCustomer } from './invoiceHtml';

export function shareText(order = {}, business = null) {
  const customer = saleCustomer(order);
  return [
    customer.name ? `প্রিয় ${customer.name},` : null,
    `${businessTitle(business)} থেকে আপনার কেনাকাটার হিসাব:`,
    `ইনভয়েস: ${order.order_number || ''}`,
    `তারিখ: ${formatDate(order.order_date || order.created_at)}`,
    `মোট: ${formatMoney(order.total_amount)}`,
    // A sale keeps what was paid on its day; money collected later is on the customer's account, not here.
    `বিক্রয়ের সময় পরিশোধিত: ${formatMoney(order.paid_amount)}`,
    Number(order.due_amount) > 0 ? `বিক্রয়ের সময় বাকি: ${formatMoney(order.due_amount)}` : null,
    'ধন্যবাদ।',
  ].filter(Boolean).join('\n');
}

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

/** A Bangladesh mobile number as 8801XXXXXXXXX, or null. */
export function mobileNumber(phone) {
  const digits = String(phone || '')
    .replace(/[০-৯]/g, (d) => String(BANGLA_DIGITS.indexOf(d)))
    .replace(/\D/g, '');
  const match = /^(?:880|0)?(1[3-9]\d{8})$/.exec(digits);
  return match ? `880${match[1]}` : null;
}

/** Without a usable number the app opens and the receiver is chosen there. */
export function shareLinks(phone, text) {
  const number = mobileNumber(phone);
  const body = encodeURIComponent(text);
  return {
    number,
    whatsapp: `https://wa.me/${number || ''}?text=${body}`,
    sms: `sms:${number ? `+${number}` : ''}?body=${body}`,
  };
}

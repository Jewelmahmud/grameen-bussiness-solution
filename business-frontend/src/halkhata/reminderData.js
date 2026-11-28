/** What the SMS reminder screen shows; the server decides who may be messaged. */
const bn = (n) => Number(n || 0).toLocaleString('bn-BD');

const REASONS = {
  no_due: 'বাকি নেই',
  bad_phone: 'ফোন নম্বর সঠিক নয়',
  already_today: 'আজ একবার পাঠানো হয়েছে',
  quota: 'এই মাসের এসএমএস সীমা শেষ',
};

/** Opens the phone's own SMS app with the message filled in; the shop sends it itself. */
export function smsLink(phone, message) {
  const number = String(phone || '').replace(/[^\d+]/g, '');
  return number ? `sms:${number}?body=${encodeURIComponent(message || '')}` : '';
}

export function reminderResultText(result = {}, customers = []) {
  const names = new Map(customers.map((c) => [c.customer_uuid, c.name]));
  return {
    summary: `পাঠানো হয়েছে ${bn(result.sent)} · ব্যর্থ ${bn(result.failed)} · বাদ ${bn(result.skipped)}`,
    problems: (result.results || [])
      .filter((r) => r.status !== 'sent')
      .map((r) => `${names.get(r.customer_uuid) || 'গ্রাহক'}: ${REASONS[r.reason] || r.reason}`),
  };
}

export const SMS_STATUS = { sent: 'পৌঁছেছে গেটওয়েতে', failed: 'ব্যর্থ', pending: 'অপেক্ষমাণ' };

/** Ticked when the dialog opens: late customers who can be messaged today. */
export const preselected = (customers = []) => customers
  .filter((c) => Number(c.overdue) > 0 && c.phone_ok && !c.reminded_today)
  .map((c) => c.customer_uuid);

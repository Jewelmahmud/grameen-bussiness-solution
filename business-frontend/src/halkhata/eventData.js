/**
 * Halkhata events, invitations and settings: what the screens show and send.
 * The server decides (statuses, dues, what may be collected); these checks only mirror its rules.
 */
const text = (v) => String(v == null ? '' : v).trim();
const isAmount = (v) => text(v) === '' || (Number.isFinite(Number(v)) && Number(v) >= 0);

export const EVENT_STATUS = {
  planned: { label: 'পরিকল্পিত', color: 'info', action: '' },
  active: { label: 'চলছে', color: 'success', action: 'শুরু করুন' },
  completed: { label: 'শেষ', color: 'default', action: 'শেষ করুন' },
  cancelled: { label: 'বাতিল', color: 'error', action: 'বাতিল করুন' },
};

export const INVITATION_STATUS = { pending: 'আমন্ত্রিত', attended: 'উপস্থিত', cancelled: 'বাতিল' };

export const PLACEHOLDERS = '{name} = গ্রাহকের নাম, {business} = দোকানের নাম, {due} = বাকি, {date} = তারিখ, {venue} = স্থান, {code} = আমন্ত্রণ কোড';

const NEXT_STATUS = { planned: ['active', 'completed', 'cancelled'], active: ['completed', 'cancelled'] };
export const nextStatuses = (status) => NEXT_STATUS[status] || [];
export const isOpen = (status) => Boolean(NEXT_STATUS[status]);

export function eventProblem({ name, date, budget }) {
  if (!text(name)) return 'হালখাতার নাম দিন';
  if (!text(date)) return 'হালখাতার তারিখ দিন';
  if (!isAmount(budget)) return 'আপ্যায়ন বাজেট সঠিক নয়';
  return null;
}

/** Every field is sent, so clearing one on edit clears it on the server too. */
export function buildEventPayload({ name, date, time, venue, message, budget }) {
  return {
    event_name: text(name),
    event_date: text(date),
    event_time: text(time),
    venue: text(venue),
    invitation_message: text(message),
    treat_budget: Number(budget) || 0,
  };
}

export const eventForm = (event) => ({
  name: event?.event_name || '',
  date: event?.event_date || '',
  time: String(event?.event_time || '').slice(0, 5),
  venue: event?.venue || '',
  message: event?.message || '',
  budget: event?.treat_budget ? String(event.treat_budget) : '',
});

export function attendProblem({ amount, due, advance }) {
  if (!isAmount(amount)) return 'আদায়ের পরিমাণ সঠিক নয়';
  if (!advance && Number(amount || 0) > Math.max(Number(due) || 0, 0)) {
    return 'বাকির চেয়ে বেশি টাকা নিতে হলে "অগ্রিম হিসেবে নিন" বেছে নিন';
  }
  return null;
}

export function buildAttendPayload({ amount, method, treat, advance }) {
  const body = { amount: Number(amount) || 0, method: method || 'cash' };
  if (text(treat)) body.treat_received = text(treat);
  if (advance) body.advance = true;
  return body;
}

/** The per-customer treat budget from settings, for an event that has no budget of its own. */
export function treatEstimate(event, settings) {
  if (Number(event?.treat_budget) > 0) return 0;
  return (Number(settings?.treat_budget_per_customer) || 0) * (Number(event?.invited) || 0);
}

/** Invited, not yet here, and the invitation text has not been accepted by the gateway. */
export const unsent = (invitations = []) => invitations.filter((i) => i.status === 'pending' && !i.sent_at);

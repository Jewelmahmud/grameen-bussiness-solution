/** Pure rules for halkhata events, invitations and settings. */
const { round2, PAYMENT_METHODS } = require('../purchasing/purchaseRules');
const { isRealDate } = require('../finance/expenseRules');
const { DEFAULT_REMINDER_TEMPLATE } = require('../sms/smsRules');

const DEFAULT_INVITATION_MESSAGE = 'প্রিয় {name}, {date} তারিখে {business}-এর হালখাতায় আপনার নিমন্ত্রণ। বর্তমান বাকি ৳{due}। {venue}';

const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });

/** Trimmed text or null; longer than `max` is refused rather than cut. */
function optionalText(value, max, label) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (text.length > max) throw bad(`${label} ${max} অক্ষরের মধ্যে রাখুন`);
  return text;
}

function money(value, label) {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 999999999) throw bad(`${label} সঠিক নয়`);
  return round2(n);
}

function eventName(value) {
  const name = optionalText(value, 255, 'ইভেন্টের নাম');
  if (!name) throw bad('হালখাতার নাম দিন (event_name)');
  return name;
}

function eventDate(value) {
  if (!value || !isRealDate(String(value))) throw bad('হালখাতার তারিখ সঠিক নয় (event_date)');
  return String(value);
}

function eventTime(value) {
  const time = String(value ?? '').trim();
  if (!time) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time)) throw bad('সময় সঠিক নয় (event_time)');
  return time;
}

function planEvent(body = {}) {
  return {
    name: eventName(body.event_name),
    date: eventDate(body.event_date),
    time: eventTime(body.event_time),
    venue: optionalText(body.venue, 255, 'স্থান'),
    message: optionalText(body.invitation_message, 500, 'নিমন্ত্রণ বার্তা'),
    treatBudget: money(body.treat_budget, 'আপ্যায়ন বাজেট'),
  };
}

const NEXT_STATUS = { planned: ['active', 'completed', 'cancelled'], active: ['completed', 'cancelled'] };

/** Only the given fields change; a finished or cancelled event stays as it is. */
function planEventUpdate(current, body = {}) {
  if (!NEXT_STATUS[current.status]) throw bad('শেষ বা বাতিল হওয়া হালখাতা বদলানো যায় না');
  const changes = {};
  if (body.event_name !== undefined) changes.name = eventName(body.event_name);
  if (body.event_date !== undefined) changes.date = eventDate(body.event_date);
  if (body.event_time !== undefined) changes.time = eventTime(body.event_time);
  if (body.venue !== undefined) changes.venue = optionalText(body.venue, 255, 'স্থান');
  if (body.invitation_message !== undefined) changes.message = optionalText(body.invitation_message, 500, 'নিমন্ত্রণ বার্তা');
  if (body.treat_budget !== undefined) changes.treatBudget = money(body.treat_budget, 'আপ্যায়ন বাজেট');
  if (body.status !== undefined && body.status !== current.status) {
    if (!NEXT_STATUS[current.status].includes(body.status)) throw bad('অবস্থা এভাবে বদলানো যায় না (status)');
    changes.status = body.status;
  }
  if (!Object.keys(changes).length) throw bad('বদলানোর মতো কিছু দেওয়া হয়নি');
  return changes;
}

/** A customer came to the halkhata; they may or may not pay. */
function planAttendance(body = {}) {
  const method = body.method ? String(body.method) : 'cash';
  if (!Object.prototype.hasOwnProperty.call(PAYMENT_METHODS, method)) throw bad('পেমেন্ট পদ্ধতি অবৈধ (method)');
  return {
    amount: money(body.amount, 'আদায়ের পরিমাণ'),
    method,
    treat: optionalText(body.treat_received, 255, 'আপ্যায়নের বিবরণ'),
    advance: body.advance === true,
  };
}

function planSettings(body = {}) {
  return {
    invitationMessage: optionalText(body.invitation_message, 500, 'নিমন্ত্রণ বার্তা'),
    reminderMessage: optionalText(body.reminder_message, 500, 'তাগাদা বার্তা'),
    treatBudget: money(body.treat_budget_per_customer, 'আপ্যায়ন বাজেট'),
  };
}

module.exports = {
  DEFAULT_INVITATION_MESSAGE, DEFAULT_REMINDER_TEMPLATE,
  planEvent, planEventUpdate, planAttendance, planSettings,
};

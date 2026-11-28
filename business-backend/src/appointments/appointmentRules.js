/**
 * Pure business rules for Phase 7 Pack 6:
 * - appointment_queue (bookings & live token queue)
 * - subscription_recurring_billing (plans, subscriptions, recurring invoices)
 */
const { isRealDate } = require('../finance/expenseRules');
const { round2 } = require('../purchasing/purchaseRules');

const BOOKING_STATUSES = Object.freeze(['waiting', 'in_service', 'completed', 'no_show', 'cancelled']);
const BOOKING_TRANSITIONS = Object.freeze({
  waiting: ['in_service', 'completed', 'no_show', 'cancelled'],
  in_service: ['completed', 'cancelled'],
  completed: [],
  no_show: [],
  cancelled: [],
});

const BILLING_INTERVALS = Object.freeze(['weekly', 'monthly', 'quarterly', 'yearly']);

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function conflict(message) {
  const err = new Error(message);
  err.statusCode = 409;
  return err;
}

function planBooking(data = {}, { today } = {}) {
  const customerName = String(data.customer_name || data.customerName || '').trim();
  if (!customerName) throw badRequest('গ্রাহকের নাম দিন');
  const serviceName = String(data.service_name || data.serviceName || '').trim();
  if (!serviceName) throw badRequest('সেবার নাম দিন');
  const bookingDate = String(data.booking_date || data.bookingDate || today || '').trim().slice(0, 10);
  if (bookingDate && !isRealDate(bookingDate)) throw badRequest('বুকিংয়ের তারিখ সঠিক YYYY-MM-DD ফরম্যাটে দিন');
  const fee = round2(Number(data.fee || 0));
  if (!Number.isFinite(fee) || fee < 0) throw badRequest('ফি শূন্য বা তার বেশি হতে হবে');

  return {
    customerName: customerName.slice(0, 150),
    customerPhone: data.customer_phone ? String(data.customer_phone).trim().slice(0, 30) : null,
    serviceName: serviceName.slice(0, 150),
    staffName: data.staff_name ? String(data.staff_name).trim().slice(0, 150) : null,
    bookingDate: bookingDate || today || new Date().toISOString().slice(0, 10),
    timeSlot: data.time_slot ? String(data.time_slot).trim().slice(0, 40) : null,
    fee,
    notes: data.notes ? String(data.notes).trim().slice(0, 500) : null,
  };
}

function validateBookingTransition(fromStatus, toStatus) {
  if (!BOOKING_STATUSES.includes(toStatus)) throw badRequest('অবৈধ বুকিং স্ট্যাটাস');
  if (fromStatus === toStatus) throw conflict('বুকিং ইতিমধ্যেই এই স্ট্যাটাসে আছে');
  if (!(BOOKING_TRANSITIONS[fromStatus] || []).includes(toStatus)) {
    throw conflict(`${fromStatus} থেকে ${toStatus} স্ট্যাটাসে পরিবর্তন করা যাবে না`);
  }
}

function planRecurringPlan(data = {}) {
  const name = String(data.name || '').trim();
  if (!name) throw badRequest('প্ল্যানের নাম দিন');
  const billingInterval = String(data.billing_interval || data.billingInterval || 'monthly').trim().toLowerCase();
  if (!BILLING_INTERVALS.includes(billingInterval)) {
    throw badRequest('বিলিং সময়কাল weekly, monthly, quarterly বা yearly হতে হবে');
  }
  const amount = round2(Number(data.amount || 0));
  if (!Number.isFinite(amount) || amount <= 0) throw badRequest('প্ল্যানের মূল্য শূন্যের বেশি হতে হবে');

  return {
    name: name.slice(0, 150),
    billingInterval,
    amount,
    description: data.description ? String(data.description).trim().slice(0, 500) : null,
  };
}

function computeNextBillingDate(fromDateStr, interval = 'monthly') {
  const [y, m, d] = String(fromDateStr).slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (interval === 'weekly') dt.setUTCDate(dt.getUTCDate() + 7);
  else if (interval === 'quarterly') dt.setUTCMonth(dt.getUTCMonth() + 3);
  else if (interval === 'yearly') dt.setUTCFullYear(dt.getUTCFullYear() + 1);
  else dt.setUTCMonth(dt.getUTCMonth() + 1);
  return dt.toISOString().slice(0, 10);
}

module.exports = {
  BOOKING_STATUSES,
  BILLING_INTERVALS,
  planBooking,
  validateBookingTransition,
  planRecurringPlan,
  computeNextBillingDate,
};

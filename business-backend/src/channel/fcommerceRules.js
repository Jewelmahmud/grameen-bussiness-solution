/**
 * Pure business rules for Phase 7 Pack 7: online_marketplace_channel (F-commerce orders & courier dispatch)
 */
const { round2 } = require('../purchasing/purchaseRules');

const CHANNELS = Object.freeze(['facebook', 'whatsapp', 'instagram', 'website', 'phone']);
const STATUSES = Object.freeze(['new', 'confirmed', 'packed', 'shipped', 'delivered', 'returned', 'cancelled']);
const TRANSITIONS = Object.freeze({
  new: ['confirmed', 'packed', 'shipped', 'cancelled'],
  confirmed: ['packed', 'shipped', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'returned'],
  delivered: [],
  returned: [],
  cancelled: [],
});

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

function planFcommerceOrder(data = {}) {
  const channel = String(data.channel || 'facebook').trim().toLowerCase();
  if (!CHANNELS.includes(channel)) throw badRequest('চ্যানেল facebook, whatsapp, instagram, website বা phone হতে হবে');
  const customerName = String(data.customer_name || data.customerName || '').trim();
  const customerPhone = String(data.customer_phone || data.customerPhone || '').trim();
  const deliveryAddress = String(data.delivery_address || data.deliveryAddress || '').trim();
  if (!customerName) throw badRequest('গ্রাহকের নাম দিন');
  if (!customerPhone) throw badRequest('গ্রাহকের ফোন নম্বর দিন');
  if (!deliveryAddress) throw badRequest('ডেলিভারি ঠিকানা দিন');

  const rawItems = Array.isArray(data.items) ? data.items : [];
  if (rawItems.length === 0) throw badRequest('কমপক্ষে একটি পণ্য যোগ করুন');

  let subtotal = 0;
  const items = rawItems.map((it) => {
    const name = String(it.name || it.product_name || '').trim();
    const quantity = round2(Number(it.quantity || 0));
    const unitPrice = round2(Number(it.unit_price ?? it.unitPrice ?? 0));
    if (!name || !(quantity > 0) || unitPrice < 0) throw badRequest('প্রতিটি পণ্যের নাম, পরিমাণ ও দাম সঠিকভাবে দিন');
    const lineTotal = round2(quantity * unitPrice);
    subtotal = round2(subtotal + lineTotal);
    return { product_uuid: it.product_uuid || null, name: name.slice(0, 150), quantity, unit_price: unitPrice, line_total: lineTotal };
  });

  const deliveryCharge = round2(Math.max(0, Number(data.delivery_charge ?? data.deliveryCharge ?? 0)));
  const advancePaid = round2(Math.max(0, Number(data.advance_paid ?? data.advancePaid ?? 0)));
  const grandTotal = round2(subtotal + deliveryCharge);
  if (advancePaid > grandTotal) throw badRequest('অগ্রিম পেমেন্ট মোট বিলের বেশি হতে পারবে না');
  const codAmount = round2(grandTotal - advancePaid);

  return {
    channel,
    customerName: customerName.slice(0, 150),
    customerPhone: customerPhone.slice(0, 30),
    deliveryAddress: deliveryAddress.slice(0, 500),
    district: data.district ? String(data.district).trim().slice(0, 80) : null,
    items,
    subtotal,
    deliveryCharge,
    advancePaid,
    codAmount,
    notes: data.notes ? String(data.notes).trim().slice(0, 500) : null,
  };
}

function validateFcommerceTransition(fromStatus, toStatus) {
  if (!STATUSES.includes(toStatus)) throw badRequest('অবৈধ অর্ডার স্ট্যাটাস');
  if (fromStatus === toStatus) throw conflict('অর্ডারটি ইতিমধ্যেই এই স্ট্যাটাসে আছে');
  if (!(TRANSITIONS[fromStatus] || []).includes(toStatus)) {
    throw conflict(`${fromStatus} থেকে ${toStatus} স্ট্যাটাসে পরিবর্তন করা যাবে না`);
  }
}

module.exports = { CHANNELS, STATUSES, planFcommerceOrder, validateFcommerceTransition };

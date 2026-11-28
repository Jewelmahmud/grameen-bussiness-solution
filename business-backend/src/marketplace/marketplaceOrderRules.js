const SecurityUtils = require('../utils/security');

const DEFAULT_COMMISSION_RATE = 0.05;
const DELIVERY_FEE_FLAT = 60;
const PAYMENT_METHODS = ['cod', 'bkash', 'nagad', 'card'];
const FULFILLMENT_STATUSES = ['placed', 'packed', 'shipped', 'delivered', 'cancelled'];
const COURIER_PROVIDERS = ['pathao', 'steadfast', 'redx', 'sundarban', 'self', 'other'];
const RETURN_STATUSES = ['none', 'requested', 'approved', 'rejected'];

function fail(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function todayInDhaka() {
  return new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10);
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Validate buyer checkout payload.
 */
function planCheckoutInput(body = {}) {
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    throw fail(400, 'আপনার কার্ট খালি');
  }

  const merged = new Map();
  for (const row of rawItems) {
    const productUuid = row?.product_uuid || row?.id;
    if (!SecurityUtils.isValidUUID(String(productUuid || ''))) {
      throw fail(400, 'অবৈধ পণ্য আইডি');
    }
    const qty = Number(row?.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 999) {
      throw fail(400, 'পণ্যের পরিমাণ অবশ্যই ১ থেকে ৯৯৯-এর মধ্যে পূর্ণসংখ্যা হতে হবে');
    }
    merged.set(productUuid, (merged.get(productUuid) || 0) + qty);
  }

  const ship = body.shipping_address && typeof body.shipping_address === 'object' ? body.shipping_address : {};
  const name = String(ship.name || '').trim();
  if (!name) throw fail(400, 'প্রাপকের নাম দিন');

  const phone = String(ship.phone || '').replace(/[\s-]/g, '');
  if (!/^01[3-9]\d{8}$/.test(phone)) {
    throw fail(400, 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (01XXXXXXXXX)');
  }

  const address = String(ship.address || '').trim();
  if (!address) throw fail(400, 'ডেলিভারি ঠিকানা দিন');

  const paymentMethod = body.payment_method ? String(body.payment_method).toLowerCase() : 'cod';
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    throw fail(400, 'অবৈধ পেমেন্ট মাধ্যম (cod, bkash, nagad, বা card হতে হবে)');
  }

  return {
    items: [...merged.entries()].map(([product_uuid, quantity]) => ({ product_uuid, quantity })),
    shippingAddress: {
      name: name.slice(0, 120),
      phone,
      address: address.slice(0, 500),
      city: ship.city ? String(ship.city).trim().slice(0, 80) : '',
      notes: ship.notes ? String(ship.notes).trim().slice(0, 300) : '',
    },
    paymentMethod,
  };
}

/**
 * Group priced cart lines by business_uuid and compute totals + platform commission.
 */
function splitCartBySeller(pricedItems = [], shippingPerSeller = DELIVERY_FEE_FLAT) {
  const byBiz = new Map();
  for (const item of pricedItems) {
    const key = item.business_uuid;
    if (!byBiz.has(key)) {
      byBiz.set(key, {
        tenant_uuid: item.tenant_uuid,
        business_uuid: item.business_uuid,
        business_name: item.business_name || '',
        warehouse_uuid: item.warehouse_uuid || null,
        items: [],
        subtotal: 0,
      });
    }
    const g = byBiz.get(key);
    const lineTotal = round2(Number(item.unit_price) * Number(item.quantity));
    g.items.push({ ...item, line_total: lineTotal });
    g.subtotal = round2(g.subtotal + lineTotal);
  }

  return [...byBiz.values()].map((g) => {
    const shippingCost = round2(shippingPerSeller);
    const totalAmount = round2(g.subtotal + shippingCost);
    const commissionRate = DEFAULT_COMMISSION_RATE;
    const commissionAmount = round2(g.subtotal * commissionRate);
    const vendorPayoutAmount = round2(g.subtotal - commissionAmount);
    return {
      ...g,
      shippingCost,
      totalAmount,
      commissionRate,
      commissionAmount,
      vendorPayoutAmount,
    };
  });
}

function formatBuyerOrderNotes(shippingAddress, commissionRate, commissionAmount, vendorPayoutAmount) {
  return JSON.stringify({
    source: 'grameenbazaar',
    fulfillment_status: 'placed',
    shipping_address: shippingAddress,
    commission_rate: commissionRate,
    commission_amount: commissionAmount,
    vendor_payout_amount: vendorPayoutAmount,
  });
}

function parseOrderNotes(notesText) {
  if (!notesText) return {};
  try {
    const parsed = JSON.parse(notesText);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

const ALLOWED_FULFILLMENT_TRANSITIONS = {
  placed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

function planFulfillmentUpdate(currentStatus, nextStatus) {
  const cur = FULFILLMENT_STATUSES.includes(currentStatus) ? currentStatus : 'placed';
  const next = String(nextStatus || '').toLowerCase();
  if (!FULFILLMENT_STATUSES.includes(next)) {
    throw fail(400, 'অবৈধ অর্ডার স্ট্যাটাস');
  }
  const allowed = ALLOWED_FULFILLMENT_TRANSITIONS[cur] || [];
  if (!allowed.includes(next)) {
    throw fail(409, `স্ট্যাটাস "${cur}" থেকে "${next}"-এ পরিবর্তন করা যাবে না`);
  }
  if (next === 'delivered') {
    return { fulfillmentStatus: 'delivered', orderStatus: 'completed', paymentStatus: 'paid' };
  }
  if (next === 'cancelled') {
    return { fulfillmentStatus: 'cancelled', orderStatus: 'cancelled', paymentStatus: null };
  }
  return { fulfillmentStatus: next, orderStatus: 'confirmed', paymentStatus: null };
}

function summarizeVendorWallet(orders = []) {
  let totalOrders = 0;
  let deliveredOrders = 0;
  let pendingOrders = 0;
  let grossSales = 0;
  let totalCommission = 0;
  let netEarnings = 0;
  let pendingEarnings = 0;

  for (const row of orders) {
    totalOrders += 1;
    const meta = parseOrderNotes(row.notes);
    const fStatus = meta.fulfillment_status || (row.status === 'cancelled' ? 'cancelled' : 'placed');
    if (fStatus === 'cancelled' || row.status === 'cancelled') continue;

    const sub = Number(row.subtotal) || 0;
    const comm = meta.commission_amount != null ? Number(meta.commission_amount) : round2(sub * DEFAULT_COMMISSION_RATE);
    const payout = meta.vendor_payout_amount != null ? Number(meta.vendor_payout_amount) : round2(sub - comm);

    grossSales = round2(grossSales + sub);
    totalCommission = round2(totalCommission + comm);

    if (fStatus === 'delivered' || row.status === 'completed') {
      deliveredOrders += 1;
      netEarnings = round2(netEarnings + payout);
    } else {
      pendingOrders += 1;
      pendingEarnings = round2(pendingEarnings + payout);
    }
  }

  return {
    total_orders: totalOrders,
    delivered_orders: deliveredOrders,
    pending_orders: pendingOrders,
    gross_sales: grossSales,
    total_commission: totalCommission,
    net_earnings: netEarnings,
    pending_earnings: pendingEarnings,
  };
}

function planReturnRequest(fulfillmentStatus, currentReturnStatus, input = {}) {
  if (fulfillmentStatus !== 'delivered') {
    throw fail(409, 'শুধুমাত্র ডেলিভারি সম্পন্ন হওয়া অর্ডারে রিটার্ন অনুরোধ করা যাবে');
  }
  if (currentReturnStatus === 'requested' || currentReturnStatus === 'approved') {
    throw fail(409, 'এই অর্ডারের জন্য ইতিমধ্যে রিটার্ন অনুরোধ করা হয়েছে');
  }
  const reason = String(input.reason || '').trim();
  if (!reason) {
    throw fail(400, 'রিটার্নের কারণ উল্লেখ করুন');
  }
  return {
    returnStatus: 'requested',
    reason: reason.slice(0, 500),
  };
}

function planReturnDecision(currentReturnStatus, input = {}) {
  if (currentReturnStatus !== 'requested') {
    throw fail(409, 'কোনো অপেক্ষমাণ রিটার্ন অনুরোধ নেই');
  }
  const action = String(input.action || '').toLowerCase();
  if (action !== 'approve' && action !== 'reject') {
    throw fail(400, 'অবৈধ অ্যাকশন (approve বা reject হতে হবে)');
  }
  if (action === 'approve') {
    return {
      returnStatus: 'approved',
      paymentStatus: 'refunded',
      decisionNote: null,
    };
  }
  const reason = String(input.reason || '').trim();
  if (!reason) {
    throw fail(400, 'প্রত্যাখ্যানের কারণ উল্লেখ করুন');
  }
  return {
    returnStatus: 'rejected',
    paymentStatus: null,
    decisionNote: reason.slice(0, 500),
  };
}

module.exports = {
  DEFAULT_COMMISSION_RATE,
  DELIVERY_FEE_FLAT,
  PAYMENT_METHODS,
  FULFILLMENT_STATUSES,
  COURIER_PROVIDERS,
  RETURN_STATUSES,
  ALLOWED_FULFILLMENT_TRANSITIONS,
  todayInDhaka,
  planCheckoutInput,
  splitCartBySeller,
  formatBuyerOrderNotes,
  parseOrderNotes,
  planFulfillmentUpdate,
  summarizeVendorWallet,
  planReturnRequest,
  planReturnDecision,
};

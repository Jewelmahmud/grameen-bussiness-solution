const SecurityUtils = require('../utils/security');

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });

const SPLIT_METHODS = new Set(['cash', 'card', 'mobile_banking', 'bank_transfer', 'halkhata']);

function planOpenSession(data = {}) {
  const raw = data.opening_balance !== undefined ? Number(data.opening_balance) : 0;
  if (!Number.isFinite(raw) || raw < 0) {
    throw bad('প্রারম্ভিক নগদ ব্যালেন্স শূন্য বা তার বেশি হতে হবে');
  }
  if (data.warehouse_uuid && !SecurityUtils.isValidUUID(String(data.warehouse_uuid))) {
    throw bad('অবৈধ গুদাম UUID');
  }
  return {
    opening_balance: round2(raw),
    warehouse_uuid: data.warehouse_uuid || null,
    device_id: data.device_id ? SecurityUtils.sanitizeString(String(data.device_id), { maxLength: 100 }) : null,
    client_type: data.client_type ? SecurityUtils.sanitizeString(String(data.client_type), { maxLength: 50 }) : 'web',
    notes: data.notes ? SecurityUtils.sanitizeString(String(data.notes), { maxLength: 500 }) : null,
  };
}

function planCloseSession(data = {}) {
  const raw = Number(data.closing_balance);
  if (data.closing_balance === undefined || data.closing_balance === '' || !Number.isFinite(raw) || raw < 0) {
    throw bad('সমাপনী নগদ ব্যালেন্স শূন্য বা তার বেশি হতে হবে');
  }
  return {
    closing_balance: round2(raw),
    notes: data.notes ? SecurityUtils.sanitizeString(String(data.notes), { maxLength: 500 }) : null,
  };
}

function planSplitPayments({ payments = [], total } = {}) {
  if (!Array.isArray(payments) || payments.length < 2) {
    throw bad('একাধিক পেমেন্টের জন্য কমপক্ষে দুটি মাধ্যম দিন');
  }
  const target = round2(total);
  if (!Number.isFinite(target) || target <= 0) {
    throw bad('সর্বমোট বিল শূন্যের চেয়ে বেশি হতে হবে');
  }
  const clean = [];
  let sum = 0;
  for (const p of payments) {
    const method = String(p?.method || '').toLowerCase();
    const amount = round2(p?.amount);
    if (!SPLIT_METHODS.has(method)) {
      throw bad(`অবৈধ পেমেন্ট মাধ্যম: ${method || 'empty'}`);
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      throw bad('প্রতিটি পেমেন্টের পরিমাণ শূন্যের চেয়ে বেশি হতে হবে');
    }
    clean.push({ method, amount });
    sum = round2(sum + amount);
  }
  if (Math.abs(sum - target) > 0.01) {
    throw bad(`পেমেন্টের মোট (৳${sum}) এবং বিলের মোট (৳${target}) সমান নয়`);
  }
  return {
    payments: clean,
    summaryNote: `[split] ${JSON.stringify({ payments: clean })}`,
  };
}

function parseSplitNote(notes) {
  if (!notes) return null;
  const idx = String(notes).indexOf('[split]');
  if (idx === -1) return null;
  const raw = String(notes).slice(idx + 7).trim().split('\n')[0];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.payments) ? parsed.payments : null;
  } catch {
    return null;
  }
}

function bucketForMethod(m) {
  const key = String(m || '').toLowerCase();
  if (key === 'cash') return 'cash';
  if (key === 'card') return 'card';
  if (key === 'mobile_banking' || key === 'mobile' || key === 'bkash' || key === 'nagad' || key === 'rocket') {
    return 'mobile_banking';
  }
  if (key === 'halkhata' || key === 'credit' || key === 'due' || key === 'khata') return 'halkhata';
  return 'other';
}

/** Compute shift Z-Report summary across sales (including split tenders) and approved refunds. */
function computeZReport({ session, sales = [], returns = [] }) {
  const byMethod = { cash: 0, card: 0, mobile_banking: 0, halkhata: 0, other: 0 };
  let grossSales = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  let netSales = 0;

  for (const s of sales) {
    const total = round2(s.total_amount);
    const discount = round2(s.discount_amount);
    const tax = round2(s.tax_amount);
    grossSales = round2(grossSales + total + discount);
    totalDiscount = round2(totalDiscount + discount);
    totalTax = round2(totalTax + tax);
    netSales = round2(netSales + total);

    const legs = String(s.payment_method || '').toLowerCase() === 'split'
      ? parseSplitNote(s.notes)
      : null;

    if (legs) {
      for (const leg of legs) {
        const b = bucketForMethod(leg.method);
        byMethod[b] = round2(byMethod[b] + round2(leg.amount));
      }
    } else {
      const b = bucketForMethod(s.payment_method);
      byMethod[b] = round2(byMethod[b] + total);
    }
  }

  let totalRefunds = 0;
  let cashRefunds = 0;
  for (const r of returns) {
    const amt = round2(r.refund_amount);
    totalRefunds = round2(totalRefunds + amt);
    if (bucketForMethod(r.payment_method || 'cash') === 'cash') {
      cashRefunds = round2(cashRefunds + amt);
    }
  }

  const opening = round2(session.opening_balance);
  const expected = round2(opening + byMethod.cash - cashRefunds);
  const closing = session.closing_balance !== null && session.closing_balance !== undefined
    ? round2(session.closing_balance)
    : null;
  const difference = closing !== null ? round2(closing - expected) : null;

  return {
    session_uuid: session.session_uuid,
    session_number: session.session_number,
    warehouse_uuid: session.warehouse_uuid || null,
    warehouse_name: session.warehouse_name || null,
    status: session.status,
    opening_time: session.opening_time || null,
    closing_time: session.closing_time || null,
    opening_balance: opening,
    closing_balance: closing,
    expected_balance: expected,
    difference,
    sale_count: sales.length,
    gross_sales: grossSales,
    total_discount: totalDiscount,
    total_tax: totalTax,
    net_sales: netSales,
    by_method: byMethod,
    refund_count: returns.length,
    total_refunds: totalRefunds,
    cash_refunds: cashRefunds,
  };
}

module.exports = {
  planOpenSession,
  planCloseSession,
  planSplitPayments,
  parseSplitNote,
  computeZReport,
  round2,
};

/**
 * Pure date range & chart-series helpers for reporting (Bangladesh UTC+6, integer/decimal safe).
 */
const { todayInDhaka } = require('../warranty/warrantyRules');
const { isRealDate } = require('../finance/expenseRules');
const { round2 } = require('../purchasing/purchaseRules');

const BANGLA_DAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র', 'শনি'];

const parseUtcDate = (iso) => new Date(`${iso}T00:00:00Z`);
const toIso = (dateObj) => dateObj.toISOString().slice(0, 10);

function addDays(isoDate, delta) {
  const d = parseUtcDate(isoDate);
  d.setUTCDate(d.getUTCDate() + delta);
  return toIso(d);
}

/** Resolve explicit start/end dates or fall back to current month-to-today in Dhaka. */
function resolveDateRange({ startDate, endDate } = {}, today = todayInDhaka()) {
  const end = endDate && isRealDate(endDate) ? endDate : today;
  const start = startDate && isRealDate(startDate) ? startDate : `${end.slice(0, 7)}-01`;
  if (start > end) {
    const err = new Error('শুরুর তারিখ শেষের তারিখের পরে হতে পারবে না');
    err.statusCode = 400;
    throw err;
  }
  return { startDate: start, endDate: end };
}

/** Inclusive prior window of the exact same length immediately preceding startDate. */
function previousPeriodRange(startDate, endDate) {
  const startMs = parseUtcDate(startDate).getTime();
  const endMs = parseUtcDate(endDate).getTime();
  const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  const prevEnd = addDays(startDate, -1);
  const prevStart = addDays(prevEnd, -(spanDays - 1));
  return { startDate: prevStart, endDate: prevEnd };
}

/** Pad missing calendar days between (endDate - days + 1)..endDate with 0s. */
function fillDailySeries({ endDate = todayInDhaka(), days = 7, salesRows = [], purchaseRows = [] } = {}) {
  const count = Math.min(Math.max(Number(days) || 7, 1), 90);
  const salesMap = new Map(salesRows.map((r) => [String(r.date).slice(0, 10), {
    sales: round2(Number(r.sales || 0)),
    orders: Number(r.orders || 0),
  }]));
  const purchMap = new Map(purchaseRows.map((r) => [String(r.date).slice(0, 10), round2(Number(r.purchases || 0))]));

  const out = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const date = addDays(endDate, -i);
    const weekday = parseUtcDate(date).getUTCDay();
    const s = salesMap.get(date) || { sales: 0, orders: 0 };
    const purchases = purchMap.get(date) || 0;
    out.push({
      date,
      name: BANGLA_DAYS[weekday] || date.slice(5),
      sales: s.sales,
      purchases,
      orders: s.orders,
    });
  }
  return out;
}

/** Percentage growth; returns 0 when both 0, null when previous is 0 and current > 0. */
function growthPct(current, previous) {
  const cur = Number(current || 0);
  const prev = Number(previous || 0);
  if (prev === 0) return cur === 0 ? 0 : null;
  return Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10;
}

module.exports = {
  BANGLA_DAYS,
  addDays,
  resolveDateRange,
  previousPeriodRange,
  fillDailySeries,
  growthPct,
};

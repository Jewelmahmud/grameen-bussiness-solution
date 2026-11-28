const { diffDays, toDateString } = require('../billing/billingRules');
const { round2 } = require('../purchasing/purchaseRules');

/** Map age in days to standard 0-30 / 31-60 / 61-90 / 90+ ageing bucket key. */
function bucketOfAge(days) {
  const n = Number(days || 0);
  if (n <= 30) return 'current';
  if (n <= 60) return 'days_31_60';
  if (n <= 90) return 'days_61_90';
  return 'over_90';
}

/**
 * What is still unpaid of one party's debt, in ageing buckets as of `asOfDate`, and how much of
 * it is late. `credits` are tied to a charge (a return or payment on that sale / order) and reduce
 * it first; what is left over, credits for a charge that is not listed, and `totalCredits`
 * (untied money) reduce the oldest debt first: `openingDue`, then charges by date.
 * Late = unpaid with a due date before `asOfDate`; no due date is never late.
 *
 * @param charges [{ id?, date, dueDate?, amount }]
 * @param credits [{ chargeId, amount }]
 */
function computeFifoAgeing({
  openingDue = 0,
  openingDate = null,
  charges = [],
  credits = [],
  totalCredits = 0,
  asOfDate,
} = {}) {
  const cutoff = toDateString(asOfDate) || '';
  const queue = [];

  if (Number(openingDue) > 0) {
    queue.push({
      date: toDateString(openingDate) || cutoff,
      dueDate: null,
      unpaid: round2(openingDue),
    });
  }

  (Array.isArray(charges) ? charges : [])
    .filter((c) => Number(c?.amount) > 0)
    .map((c) => ({
      id: c.id,
      date: toDateString(c.date) || cutoff,
      dueDate: toDateString(c.dueDate),
      unpaid: round2(c.amount),
    }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .forEach((c) => queue.push(c));

  /** Take as much of `amount` as the item still owes; returns what is left of the amount. */
  const absorb = (item, amount) => {
    const taken = Math.min(item.unpaid, amount);
    item.unpaid = round2(item.unpaid - taken);
    return round2(amount - taken);
  };

  let remainingCredit = Math.max(0, round2(totalCredits));
  const byId = new Map(queue.filter((item) => item.id).map((item) => [item.id, item]));

  (Array.isArray(credits) ? credits : []).forEach((credit) => {
    const amount = Math.max(0, round2(credit?.amount));
    const item = byId.get(credit?.chargeId);
    remainingCredit = round2(remainingCredit + (item ? absorb(item, amount) : amount));
  });

  const buckets = {
    total: 0,
    current: 0,
    days_31_60: 0,
    days_61_90: 0,
    over_90: 0,
    oldestUnpaidDate: null,
    overdue: 0,
    oldestDueDate: null,
  };

  queue.forEach((item) => {
    if (remainingCredit > 0) remainingCredit = absorb(item, remainingCredit);
    if (!(item.unpaid > 0)) return;
    const bucket = bucketOfAge(diffDays(item.date, cutoff));
    buckets[bucket] = round2(buckets[bucket] + item.unpaid);
    if (!buckets.oldestUnpaidDate || item.date < buckets.oldestUnpaidDate) {
      buckets.oldestUnpaidDate = item.date;
    }
    if (item.dueDate && item.dueDate < cutoff) {
      buckets.overdue = round2(buckets.overdue + item.unpaid);
      if (!buckets.oldestDueDate || item.dueDate < buckets.oldestDueDate) {
        buckets.oldestDueDate = item.dueDate;
      }
    }
  });

  buckets.total = round2(
    buckets.current + buckets.days_31_60 + buckets.days_61_90 + buckets.over_90,
  );
  return buckets;
}

/**
 * Excludes settled zero-balance parties, sorts largest balance first, and
 * sums report-level bucket totals.
 */
function aggregateAgeingReport(rows = []) {
  const items = (Array.isArray(rows) ? rows : [])
    .filter((r) => round2(r?.total) > 0 || round2(r?.advance) > 0)
    .sort((a, b) => Number(b.total) - Number(a.total));

  const totals = {
    count: items.length,
    total: 0,
    current: 0,
    days_31_60: 0,
    days_61_90: 0,
    over_90: 0,
    overdue: 0,
  };

  items.forEach((item) => {
    totals.total = round2(totals.total + Number(item.total || 0));
    totals.current = round2(totals.current + Number(item.current || 0));
    totals.days_31_60 = round2(totals.days_31_60 + Number(item.days_31_60 || 0));
    totals.days_61_90 = round2(totals.days_61_90 + Number(item.days_61_90 || 0));
    totals.over_90 = round2(totals.over_90 + Number(item.over_90 || 0));
    totals.overdue = round2(totals.overdue + Number(item.overdue || 0));
  });

  // Money paid ahead is shown beside the debt, never netted into the age buckets.
  if (items.some((item) => Number(item.advance) > 0)) {
    totals.advance = round2(items.reduce((sum, item) => sum + Number(item.advance || 0), 0));
  }

  return { items, totals };
}

const SUPPLIER_KIND_ORDER = { purchase_order: 0, purchase_return: 1, debit_note: 1, supplier_payment: 2, supplier_advance: 2 };
const timeOf = (v) => {
  const t = v instanceof Date ? v.getTime() : Date.parse(v);
  return Number.isNaN(t) ? 0 : t;
};
const compareSupplierEvents = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1
  : (timeOf(a.created_at) - timeOf(b.created_at))
    || ((SUPPLIER_KIND_ORDER[a.kind] ?? 9) - (SUPPLIER_KIND_ORDER[b.kind] ?? 9)));

/**
 * Builds one supplier's payable statement for `[start, end]`:
 * purchase_order increases payable; purchase_return, debit_note, supplier_payment and supplier_advance reduce it
 * (a balance below zero is money paid ahead).
 */
function buildSupplierStatement({ openingBalance = 0, events = [], start, end }) {
  const sorted = (Array.isArray(events) ? events : [])
    .map((e) => ({ ...e, date: toDateString(e.date) }))
    .filter((e) => e.date && e.date <= end)
    .sort(compareSupplierEvents);

  const sign = (e) => (e.kind === 'purchase_order' ? 1 : -1);
  let running = round2(openingBalance);
  sorted.forEach((e) => {
    if (e.date < start) {
      running = round2(running + sign(e) * Number(e.amount || 0));
    }
  });
  const opening = running;

  const totals = { charges: 0, credits: 0 };
  const lines = sorted
    .filter((e) => e.date >= start)
    .map((e) => {
      const amount = round2(e.amount);
      const charge = sign(e) > 0 ? amount : 0;
      const credit = sign(e) > 0 ? 0 : amount;
      running = round2(running + charge - credit);
      totals.charges = round2(totals.charges + charge);
      totals.credits = round2(totals.credits + credit);
      const line = {
        date: e.date,
        kind: e.kind,
        ref: e.ref,
        charge,
        credit,
        balance: running,
        created_at: e.created_at,
      };
      if (charge && e.due_date) line.due_date = e.due_date;
      return line;
    });

  return {
    start,
    end,
    opening,
    lines,
    totals,
    closing: running,
  };
}

module.exports = {
  bucketOfAge,
  computeFifoAgeing,
  aggregateAgeingReport,
  buildSupplierStatement,
};

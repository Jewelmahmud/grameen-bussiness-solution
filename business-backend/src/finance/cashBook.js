/**
 * Pure cash-book logic: turn dated money-in / money-out entries into a ledger with a running
 * balance per payment method. The entries come from real rows (sales, supplier payments,
 * expenses, refunds); nothing is stored separately, so the book cannot drift from them.
 */
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/**
 * Payment method type for a sale's free-text payment method.
 * Returns null for credit sales (halkhata): no money moved, so they stay out of the book.
 */
function saleMethodType(raw) {
  const m = String(raw || '').trim().toLowerCase();
  if (!m || m === 'cash') return 'cash';
  if (['halkhata', 'credit', 'due', 'khata'].includes(m)) return null;
  if (['bkash', 'nagad', 'rocket', 'upay', 'mobile', 'mobile_banking'].includes(m)) return 'mobile_banking';
  if (m === 'card') return 'card';
  if (['bank', 'bank_transfer'].includes(m)) return 'bank_transfer';
  if (m === 'cheque' || m === 'check') return 'cheque';
  return 'other';
}

const byTime = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.created_at) < String(b.created_at) ? -1 : String(a.created_at) > String(b.created_at) ? 1 : 0);

/**
 * @param {Array<{date:string, method:string, in:number, out:number, kind:string, ref:string, description:string, created_at:string}>} entries
 *        every entry up to the end date (earlier ones make the opening balance)
 * @param {{start:string, end:string, method?:string}} range  dates as YYYY-MM-DD
 */
function buildCashBook(entries, { start, end, method } = {}) {
  const wanted = entries.filter((x) => x.date <= end && (!method || x.method === method)).sort(byTime);

  const methods = [...new Set(wanted.map((x) => x.method))];
  const opening = {};
  const byMethod = {};
  methods.forEach((m) => { opening[m] = 0; byMethod[m] = { opening: 0, in: 0, out: 0, closing: 0 }; });

  const running = {};
  methods.forEach((m) => { running[m] = 0; });
  const rows = [];

  for (const x of wanted) {
    if (x.date < start) {
      running[x.method] = round2(running[x.method] + x.in - x.out);
      opening[x.method] = running[x.method];
      byMethod[x.method].opening = running[x.method];
    }
  }
  methods.forEach((m) => { byMethod[m].closing = byMethod[m].opening; });

  for (const x of wanted) {
    if (x.date < start) continue;
    running[x.method] = round2(running[x.method] + x.in - x.out);
    const b = byMethod[x.method];
    b.in = round2(b.in + x.in);
    b.out = round2(b.out + x.out);
    b.closing = running[x.method];
    rows.push({ ...x, in: round2(x.in), out: round2(x.out), balance: running[x.method] });
  }

  const sum = (key) => round2(Object.values(byMethod).reduce((s, b) => s + b[key], 0));
  return {
    start, end, method: method || null, opening, byMethod, rows,
    totals: { opening: sum('opening'), in: sum('in'), out: sum('out'), closing: sum('closing') },
  };
}

module.exports = { buildCashBook, saleMethodType, round2 };

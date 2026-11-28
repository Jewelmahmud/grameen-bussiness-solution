import { todayInDhaka } from '../finance/financeData';
import { methodLabel } from '../finance/financeData';

const parseUtc = (iso) => new Date(`${iso}T00:00:00Z`);
const toIso = (d) => d.toISOString().slice(0, 10);

export function addDaysIso(iso, delta) {
  const d = parseUtc(iso);
  d.setUTCDate(d.getUTCDate() + delta);
  return toIso(d);
}

/** Return { start, end } YYYY-MM-DD range in Dhaka time for '7d' | '30d' | '90d' | '1y'. */
export function rangeForPreset(preset = '30d', endDate = todayInDhaka()) {
  const end = endDate;
  if (preset === '7d') return { start: addDaysIso(end, -6), end };
  if (preset === '90d') return { start: addDaysIso(end, -89), end };
  if (preset === '1y') return { start: addDaysIso(end, -364), end };
  return { start: addDaysIso(end, -29), end };
}

export function formatBdt(amount) {
  const n = Number(amount || 0);
  return `${n < 0 ? '-' : ''}৳${Math.abs(Math.round(n)).toLocaleString('bn-BD')}`;
}

export function formatPct(val) {
  if (val === null || val === undefined) return 'নতুন';
  const n = Number(val);
  if (!Number.isFinite(n)) return '০%';
  return `${n >= 0 ? '+' : ''}${n}%`;
}

export { methodLabel };

export function buildSalesAnalyticsCsv(report = {}) {
  const headers = ['পণ্য', 'বিভাগ', 'বিক্রিত পরিমাণ', 'বিক্রয় (৳)', 'ক্রয়মূল্য (৳)', 'মোট লাভ (৳)'];
  const rows = (report.by_product || []).map((p) => {
    const rev = Number(p.revenue || 0);
    const cost = Number(p.cost || 0);
    return [p.product_name || '', p.category_name || '', Number(p.qty_sold || 0), rev, cost, rev - cost];
  });
  return { headers, rows };
}

export function buildBusinessAnalysisCsv(analysis = {}) {
  const headers = ['পণ্য', 'বিভাগ', 'ইউনিট', 'আয় (৳)', 'খরচ (৳)', 'লাভ (৳)', 'লাভের হার (%)'];
  const rows = (analysis.top_products || []).map((p) => [
    p.name || '',
    p.category_name || '',
    Number(p.units || 0),
    Number(p.revenue || 0),
    Number(p.cost || 0),
    Number(p.profit || 0),
    Number(p.margin_pct || 0),
  ]);
  return { headers, rows };
}

/**
 * Pure presentation, formatting, and CSV export helpers for subscription billing.
 * Kept free of src/locales imports so Jest specs never hit Webpack require.context.
 */

export const BILLING_STATUS_META = Object.freeze({
  active: { label: 'সক্রিয়', color: 'success' },
  trial: { label: 'ট্রায়াল', color: 'info' },
  grace: { label: 'গ্রেস পিরিয়ড', color: 'warning' },
  expired: { label: 'মেয়াদোত্তীর্ণ', color: 'error' },
  free: { label: 'ফ্রি', color: 'default' },
  legacy: { label: 'লিগ্যাসি', color: 'primary' },
  suspended: { label: 'স্থগিত', color: 'error' },
  cancelled: { label: 'বাতিল', color: 'default' },
});

export const BILLING_ACTION_LABELS = Object.freeze({
  activate: 'নতুন চালু',
  renew: 'রিনিউ',
  upgrade: 'আপগ্রেড',
  downgrade: 'ডাউনগ্রেড',
  trial: 'ফ্রি ট্রায়াল',
});

export const BILLING_PERIOD_LABELS = Object.freeze({
  monthly: 'মাসিক',
  annual: 'বার্ষিক',
});

export const INVOICE_STATUS_LABELS = Object.freeze({
  paid: { label: 'পরিশোধিত', color: 'success' },
  void: { label: 'বাতিল', color: 'default' },
  refunded: { label: 'ফেরত', color: 'warning' },
});

export function formatBillingAmount(amount) {
  return `৳${(Number(amount) || 0).toLocaleString('bn-BD')}`;
}

export function formatBillingDate(dateStr) {
  if (!dateStr) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr).trim());
  if (!match) return String(dateStr);
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return utc.toLocaleDateString('bn-BD', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export const INVOICE_CSV_COLUMNS = [
  { key: 'invoice_number', label: 'ইনভয়েস নম্বর' },
  { key: 'plan_code', label: 'প্ল্যান' },
  { key: 'billing_period', label: 'মেয়াদ', value: (r) => BILLING_PERIOD_LABELS[r.billing_period] || r.billing_period || '' },
  { key: 'billing_action', label: 'ধরন', value: (r) => BILLING_ACTION_LABELS[r.billing_action] || r.billing_action || '' },
  { key: 'original_amount', label: 'মূল মূল্য', value: (r) => Number(r.original_amount || 0) },
  { key: 'credit_amount', label: 'ক্রেডিট', value: (r) => Number(r.credit_amount || 0) },
  { key: 'net_amount', label: 'প্রদেয়', value: (r) => Number(r.net_amount || 0) },
  { key: 'period', label: 'সময়কাল', value: (r) => `${r.period_start || ''} - ${r.period_end || ''}`.trim() },
];

export function invoicesToCsvRows(invoices = []) {
  const list = Array.isArray(invoices) ? invoices : [];
  return {
    headers: INVOICE_CSV_COLUMNS.map((c) => c.label),
    columns: INVOICE_CSV_COLUMNS,
    rows: list.map((inv) =>
      INVOICE_CSV_COLUMNS.map((c) => (typeof c.value === 'function' ? c.value(inv) : inv?.[c.key] ?? '')),
    ),
  };
}

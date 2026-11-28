export const SPLIT_METHODS = [
  { value: 'cash', label: 'নগদ (Cash)' },
  { value: 'mobile_banking', label: 'বিকাশ / নগদ' },
  { value: 'card', label: 'কার্ড (Card)' },
  { value: 'bank_transfer', label: 'ব্যাংক ট্রান্সফার' },
];

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export function splitPaymentProblem(payments = [], targetTotal = 0) {
  const active = (payments || []).filter((p) => Number(p?.amount) > 0);
  if (active.length < 2) return 'কমপক্ষে দুটি পেমেন্ট মাধ্যমে টাকা ভাগ করুন';
  const sum = round2(active.reduce((s, p) => s + Number(p.amount || 0), 0));
  const target = round2(targetTotal);
  if (Math.abs(sum - target) > 0.01) {
    return `পেমেন্টের মোট (৳${sum}) এবং বিলের মোট (৳${target}) মিলছে না`;
  }
  return null;
}

export function formatSplitNote(payments = []) {
  const clean = (payments || [])
    .filter((p) => Number(p?.amount) > 0)
    .map((p) => ({ method: p.method || 'cash', amount: round2(p.amount) }));
  return `[split] ${JSON.stringify({ payments: clean })}`;
}

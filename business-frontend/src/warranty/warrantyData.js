/** Pure helpers for the Warranty page: API rows → view objects, labels, allowed claim moves. */

/** Stored phones are the last 10 digits; show them the local way (01XXXXXXXXX). */
const displayPhone = (p) => (p && /^\d{10}$/.test(p) ? `0${p}` : p || '');

export const normalizeWarranty = (w) => ({
  id: w.warranty_uuid,
  number: w.warranty_number,
  productName: w.product_name || '',
  invoice: w.order_number || '',
  saleDate: w.sale_date || '',
  type: w.warranty_type || 'company',
  periodMonths: Number(w.warranty_period) || 0,
  expiryDate: w.expiry_date || '',
  serial: w.serial_number || '',
  imei: w.imei || '',
  customerName: w.customer_name || '',
  customerPhone: displayPhone(w.customer_phone),
  valid: w.valid === true,
  daysLeft: Number(w.days_left) || 0,
  status: w.status || 'active',
});

export const normalizeClaim = (c) => ({
  id: c.claim_uuid,
  number: c.claim_number,
  date: c.claim_date || '',
  issue: c.issue_description || '',
  type: c.claim_type || '',
  resolutionType: c.resolution_type || '',
  resolutionNotes: c.resolution_notes || '',
  cost: Number(c.cost) || 0,
  status: c.status,
  warrantyId: c.warranty_uuid,
  productName: c.product_name || '',
  invoice: c.order_number || '',
  customerName: c.customer_name || '',
  customerPhone: displayPhone(c.customer_phone),
  serial: c.serial_number || '',
  imei: c.imei || '',
});

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function validityLabel({ valid, daysLeft, status }) {
  if (status && status !== 'active') return `Not active (${status})`;
  if (valid) return daysLeft === 0 ? 'Valid · last day today' : `Valid · ${plural(daysLeft, 'day')} left`;
  return `Expired · ${plural(Math.abs(daysLeft), 'day')} ago`;
}

export const WARRANTY_TYPE_LABEL = { company: 'Company warranty', shop: 'Shop warranty' };

export const CLAIM_TYPES = [
  { value: 'repair', label: 'Repair' },
  { value: 'replace', label: 'Replace' },
  { value: 'refund', label: 'Refund' },
  { value: 'inspection', label: 'Inspection' },
];

export const RESOLUTION_TYPES = [
  { value: 'repair', label: 'Repair' },
  { value: 'replace', label: 'Replace' },
  { value: 'refund', label: 'Refund' },
];

export const CLAIM_STATUS = {
  pending: { label: 'Pending', color: 'warning' },
  approved: { label: 'Approved', color: 'info' },
  in_progress: { label: 'In progress', color: 'primary' },
  completed: { label: 'Completed', color: 'success' },
  rejected: { label: 'Rejected', color: 'error' },
};

/** Same moves as the backend (WarrantyModel.MOVES). */
const ACTIONS = {
  pending: [{ status: 'approved', label: 'Approve' }, { status: 'rejected', label: 'Reject' }],
  approved: [{ status: 'in_progress', label: 'Start' }, { status: 'rejected', label: 'Reject' }],
  in_progress: [{ status: 'completed', label: 'Complete' }],
};
export const claimActions = (status) => ACTIONS[status] || [];

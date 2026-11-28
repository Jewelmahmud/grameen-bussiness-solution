/** Labels and view rules for the approval queue. The server decides; this only mirrors it. */
export const KINDS = ['purchase_order', 'stock_adjustment', 'expense', 'supplier_payment'];

const KIND_LABELS = {
  purchase_order: 'ক্রয় আদেশ', stock_adjustment: 'স্টক সমন্বয়', expense: 'খরচ', supplier_payment: 'সরবরাহকারী পেমেন্ট',
};
const STATUS_LABELS = { pending: 'অপেক্ষমাণ', approved: 'অনুমোদিত', rejected: 'প্রত্যাখ্যাত', cancelled: 'বাতিল' };
const STATUS_COLORS = { pending: 'warning', approved: 'success', rejected: 'error', cancelled: 'default' };

export const kindLabel = (kind) => KIND_LABELS[kind] || kind;
export const statusLabel = (status) => STATUS_LABELS[status] || status;
export const statusColor = (status) => STATUS_COLORS[status] || 'default';

/** `member` is the staff membership, or null for the owner. */
export function canDecide(request, rules, member) {
  if (!request || request.status !== 'pending') return false;
  if (!member) return true;
  if (member.userUuid && member.userUuid === request.requested_by_uuid) return false;
  const rule = (rules || []).find((r) => r.kind === request.kind);
  return member.role === 'manager' && Boolean(rule?.manager_can_approve);
}

/** The message for a save that ended in the approval queue, else ''. */
export function approvalNotice(result) {
  return result && (result.queued || result.approval)
    ? 'অনুমোদনের জন্য পাঠানো হয়েছে। অনুমোদন না হওয়া পর্যন্ত এটি কার্যকর হবে না।'
    : '';
}

/** The message after a requisition became a purchase order. */
export function orderedMessage(result) {
  const number = result?.order?.po_number;
  const made = `ক্রয় আদেশ তৈরি হয়েছে${number ? ` (${number})` : ''}`;
  const waiting = approvalNotice(result?.order);
  return waiting ? `${made}। ${waiting}` : made;
}

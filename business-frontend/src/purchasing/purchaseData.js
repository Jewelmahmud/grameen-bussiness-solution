/** Purchase orders: mapping the API shape for the Purchase page and building what it sends. */

const STATUS = {
  pending: 'অপেক্ষমাণ',
  approved: 'অনুমোদিত',
  partial: 'আংশিক গৃহীত',
  received: 'গৃহীত',
  cancelled: 'বাতিল',
};

export const statusLabel = (status) => STATUS[status] || status || '';

/** Goods can arrive while the order is open: not once it is fully received or cancelled. */
export const canReceive = (status) => ['pending', 'approved', 'partial'].includes(status);

/** Something is still owed to the supplier and the order is not cancelled. */
export const canPay = (po) => po.status !== 'cancelled' && po.payable > 0;

export const PAYMENT_METHODS = [
  { value: 'cash', label: 'নগদ' },
  { value: 'mobile_banking', label: 'মোবাইল ব্যাংকিং' },
  { value: 'bank_transfer', label: 'ব্যাংক ট্রান্সফার' },
  { value: 'cheque', label: 'চেক' },
  { value: 'card', label: 'কার্ড' },
];

/** Approve while pending; cancel while open and nothing has arrived; return what arrived and is still here. */
export const canApprove = (status) => status === 'pending';
/** Change an order only while pending with nothing received or paid (the server checks the rest). */
export const canEdit = (po) => po.status === 'pending' && !(po.paid > 0) && po.items.every((i) => i.received === 0);
export const canCancel = (po) => ['pending', 'approved'].includes(po.status) && po.items.every((i) => i.received === 0);
export const canReturn = (po) => po.status !== 'cancelled' && po.items.some((i) => i.returnable > 0);

export const statusColor = (status) => ({
  pending: 'warning', approved: 'info', partial: 'info', received: 'success', cancelled: 'error',
}[status] || 'default');

const num = (v) => Number(v || 0);

export function normalizePurchase(row = {}) {
  return {
    id: row.po_uuid,
    number: row.po_number || '',
    status: row.status || 'pending',
    supplierName: row.supplier_name || '',
    supplierPhone: row.supplier_phone || '',
    warehouseName: row.warehouse_name || '',
    date: row.purchase_date ? String(row.purchase_date).slice(0, 10) : '',
    ...(row.supplier_uuid ? { supplierId: row.supplier_uuid } : {}),
    ...(row.warehouse_uuid ? { warehouseId: row.warehouse_uuid } : {}),
    ...(row.due_date ? { dueDate: String(row.due_date).slice(0, 10) } : {}),
    ...(row.discount_amount !== undefined ? {
      discountAmount: num(row.discount_amount), shippingCost: num(row.shipping_cost), otherCost: num(row.other_cost),
    } : {}),
    expectedDate: row.expected_delivery_date ? String(row.expected_delivery_date).slice(0, 10) : null,
    total: num(row.total_amount),
    paid: num(row.paid_amount),
    due: num(row.due_amount),
    // what is still owed: the server already takes goods sent back off the balance
    payable: row.payable !== undefined && row.payable !== null ? num(row.payable) : num(row.due_amount),
    notes: row.notes || '',
    items: (Array.isArray(row.items) ? row.items : []).map((i) => {
      const ordered = num(i.quantity);
      const received = num(i.received_quantity);
      const returned = num(i.returned_quantity);
      return {
        productId: i.product_uuid,
        variantId: i.variant_uuid || null,
        name: i.product_name || i.name || '',
        ordered,
        received,
        returned,
        returnable: Math.max(0, received - returned),
        remaining: Math.max(0, ordered - received),
        unitCost: num(i.unit_cost),
        total: num(i.total),
        ...(num(i.tax_percentage) ? { taxPercentage: num(i.tax_percentage) } : {}),
        ...(num(i.discount_percentage) ? { discountPercentage: num(i.discount_percentage) } : {}),
      };
    }),
  };
}

/** Body for POST /purchasing/purchase-orders/:id/receive: only lines with something that arrived, good or bad. */
export function buildReceivePayload(lines, { challan, receivedDate, note } = {}) {
  const body = {
    items: lines.filter((l) => Number(l.receiveNow) > 0 || Number(l.rejectNow) > 0).map((l) => {
      const rejected = Number(l.rejectNow) || 0;
      const reason = String(l.rejectReason || '').trim();
      return {
        product_uuid: l.productId,
        ...(l.variantId ? { variant_uuid: l.variantId } : {}),
        received_quantity: Number(l.receiveNow) || 0,
        ...(rejected > 0 ? { rejected_quantity: rejected, ...(reason ? { reject_reason: reason } : {}) } : {}),
      };
    }),
  };
  if (String(challan || '').trim()) body.challan_number = String(challan).trim();
  if (receivedDate) body.received_date = receivedDate;
  if (String(note || '').trim()) body.note = String(note).trim();
  return body;
}

/** One row of the payment history on an order. */
export const normalizePayment = (p) => ({
  id: p.payment_uuid,
  number: p.payment_number,
  date: p.payment_date ? String(p.payment_date).slice(0, 10) : '',
  amount: num(p.amount),
  methodName: p.method_name || '',
  reference: p.transaction_id || '',
  notes: p.notes || '',
});

/** Body for POST /purchasing/purchase-orders/:id/payments: reference and note only when given. */
export function buildPaymentPayload({ amount, method, reference, notes }) {
  const ref = String(reference || '').trim();
  const note = String(notes || '').trim();
  return {
    amount: Number(amount),
    method,
    ...(ref ? { transaction_id: ref } : {}),
    ...(note ? { notes: note } : {}),
  };
}

/** Body for POST /purchasing/purchase-returns: the server prices the lines from the order. */
export function buildReturnPayload({ poId, reason, lines }) {
  const why = String(reason || '').trim();
  return {
    po_uuid: poId,
    ...(why ? { reason: why } : {}),
    items: lines.filter((l) => Number(l.returnNow) > 0).map((l) => ({
      product_uuid: l.productId,
      ...(l.variantId ? { variant_uuid: l.variantId } : {}),
      quantity: Number(l.returnNow),
    })),
  };
}

/** Body for POST /purchasing/purchase-orders: only complete lines (product, quantity above zero). */
export function buildPurchasePayload({ supplierUuid, warehouseUuid, lines, notes, dueDate }) {
  const body = {
    supplier_uuid: supplierUuid,
    warehouse_uuid: warehouseUuid,
    items: lines
      .filter((l) => l.productId && Number(l.quantity) > 0)
      .map((l) => ({ product_uuid: l.productId, quantity: Number(l.quantity), unit_cost: Number(l.unitCost) || 0 })),
  };
  const note = String(notes || '').trim();
  if (note) body.notes = note;
  // Only a date the user entered; without one the server counts the supplier's term.
  if (dueDate) body.due_date = dueDate;
  return body;
}

export const apiMessage = (e, fallback) => (e && e.response && e.response.data && e.response.data.message) || fallback;

const RETURN_STATUS = {
  completed: 'সম্পন্ন',
  approved: 'অনুমোদিত',
  pending: 'অপেক্ষমাণ',
  rejected: 'বাতিল',
  cancelled: 'বাতিল',
};

export const returnStatusLabel = (status) => RETURN_STATUS[status] || statusLabel(status);

export const returnStatusColor = (status) => ({
  completed: 'success',
  approved: 'info',
  pending: 'warning',
  rejected: 'error',
  cancelled: 'error',
}[status] || 'default');

/** One row from GET /purchasing/purchase-returns. */
export function normalizePurchaseReturn(row = {}) {
  return {
    id: row.return_uuid,
    number: row.return_number || '',
    date: row.return_date ? String(row.return_date).slice(0, 10) : '',
    supplierName: row.supplier_name || '',
    warehouseName: row.warehouse_name || '',
    total: num(row.total_amount),
    status: row.status || 'completed',
  };
}

export function filterPurchaseReturns(rows, { search = '', supplier = 'all' } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const q = String(search || '').trim().toLowerCase();
  return list.filter((r) => {
    if (supplier && supplier !== 'all' && r.supplierName !== supplier) return false;
    if (!q) return true;
    return (
      String(r.number || '').toLowerCase().includes(q)
      || String(r.supplierName || '').toLowerCase().includes(q)
      || String(r.warehouseName || '').toLowerCase().includes(q)
    );
  });
}

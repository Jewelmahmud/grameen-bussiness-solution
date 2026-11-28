/** API return (GET /sales/returns) → what the Returns page shows. */
export function normalizeReturn(row) {
  const created = row.created_at ? new Date(row.created_at) : null;
  return {
    id: row.return_uuid,
    returnNumber: row.return_number,
    originalInvoice: row.order_number || '',
    orderId: row.order_uuid,
    date: String(row.return_date || '').slice(0, 10),
    time: created ? created.toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }) : '',
    reason: row.reason || '',
    notes: row.notes || '',
    // Customer details are not linked to POS sales yet.
    customerName: '—',
    customerPhone: '',
    items: (row.items || []).map((item) => ({
      productId: item.product_uuid,
      name: item.name || '',
      quantity: Number(item.quantity),
      returnedQuantity: Number(item.quantity),
      price: Number(item.unit_price),
      total: Number(item.total),
      unit: '',
      condition: item.condition || 'good',
    })),
    subtotal: Number(row.total_amount) || 0,
    refundAmount: Number(row.refund_amount) || 0,
    status: row.status,
    approvedBy: '',
    approvedDate: '',
  };
}

/** Body for POST /sales/returns from the dialog's lines. */
export function buildReturnPayload({ orderUuid, reason, lines }) {
  return {
    order_uuid: orderUuid,
    reason,
    items: lines
      .filter((line) => Number(line.quantity) > 0)
      .map((line) => ({ product_uuid: line.productId, quantity: Number(line.quantity), condition: line.condition || 'good' })),
  };
}

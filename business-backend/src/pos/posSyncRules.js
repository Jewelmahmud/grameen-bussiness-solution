const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

function parseSyncCursor(since) {
  if (since === undefined || since === null || String(since).trim() === '') return null;
  const raw = String(since).trim();
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw fail(400, 'অবৈধ সিঙ্ক কার্সর (since ISO timestamp প্রয়োজন)');
  }
  return parsed.toISOString();
}

function normalizeDeltaLimit(limit, defaultLimit = 200, maxLimit = 500) {
  const n = Number(limit);
  if (!Number.isFinite(n) || n <= 0) return defaultLimit;
  return Math.min(Math.floor(n), maxLimit);
}

function buildOfflineBatchSale(sale = {}, req = {}) {
  const clientUuid = sale.client_uuid || sale.clientUuid || sale.client_id || sale.clientId || null;
  return {
    warehouseUuid: sale.warehouse_uuid || sale.warehouseUuid || null,
    items: Array.isArray(sale.items) ? sale.items : [],
    subtotal: sale.subtotal !== undefined && sale.subtotal !== null ? Number(sale.subtotal) : null,
    discountAmount: Number(sale.discount_amount ?? sale.discountAmount ?? 0) || 0,
    taxAmount: Number(sale.tax_amount ?? sale.taxAmount ?? 0) || 0,
    totalAmount:
      sale.total_amount !== undefined && sale.total_amount !== null
        ? Number(sale.total_amount)
        : sale.totalAmount !== undefined && sale.totalAmount !== null
          ? Number(sale.totalAmount)
          : null,
    paymentMethod: sale.payment_method || sale.paymentMethod || sale.payment_type || sale.paymentType || 'cash',
    status: sale.status || 'completed',
    saleType: sale.sale_type || sale.saleType || 'pos',
    customerInfo: sale.customer_info || sale.customerInfo || sale.customer || null,
    customerId: sale.customer_uuid || sale.customerId || sale.customer_id || null,
    dueDate: sale.due_date || sale.dueDate || null,
    loyaltyRedeemPoints: Number(sale.loyalty_redeem_points ?? sale.loyaltyRedeemPoints ?? 0) || 0,
    notes: sale.notes || 'offline_sync',
    salespersonUuid: sale.salesperson_uuid || sale.salespersonUuid || null,
    channel: req.forceChannel || sale.channel || 'pos',
    clientUuid,
  };
}

function summarizeBatchResults(results = []) {
  const storedCount = results.filter((item) => item.success).length;
  const duplicateCount = results.filter((item) => item.success && item.duplicate).length;
  const createdCount = storedCount - duplicateCount;
  const failedCount = results.length - storedCount;
  return {
    created: createdCount,
    duplicates: duplicateCount,
    failed: failedCount,
    total: results.length,
    statusCode: storedCount === results.length ? 201 : 207,
  };
}

module.exports = {
  parseSyncCursor,
  normalizeDeltaLimit,
  buildOfflineBatchSale,
  summarizeBatchResults,
};

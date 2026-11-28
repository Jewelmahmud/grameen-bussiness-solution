/**
 * Pure data helpers for Phase 1 part 2:
 * - Branches of the active business (GET/POST/PATCH /api/v1/branches)
 * - Owner-only combined summary across businesses (GET /api/v1/business/summary)
 */

const num = (v) => Number(v || 0);

export function normalizeBranch(row = {}) {
  return {
    id: row.branch_uuid,
    name: row.name || '',
    code: row.code || '',
    address: row.address || '',
    phone: row.phone || '',
    isMain: Boolean(row.is_main),
    isActive: row.is_active !== false,
  };
}

export function buildBranchPayload({ name, code, address, phone, isEdit = false }) {
  const payload = { name: String(name || '').trim() };
  const trimmedCode = String(code || '').trim();
  const trimmedAddress = String(address || '').trim();
  const trimmedPhone = String(phone || '').trim();

  if (!isEdit && trimmedCode) payload.code = trimmedCode;
  if (trimmedAddress) payload.address = trimmedAddress;
  if (trimmedPhone) payload.phone = trimmedPhone;
  return payload;
}

const mapProfit = (v) => (v === null || v === undefined ? null : num(v));

export function normalizeOwnerSummary(data = {}) {
  const businesses = (Array.isArray(data.businesses) ? data.businesses : []).map((b) => ({
    id: b.business_uuid,
    name: b.name || '',
    salesTotal: num(b.sales_total),
    cashIn: num(b.cash_in),
    cashOut: num(b.cash_out),
    totalDue: num(b.total_due),
    netProfit: mapProfit(b.net_profit),
  }));
  const t = data.totals || {};
  return {
    businesses,
    totals: {
      salesTotal: num(t.sales_total),
      cashIn: num(t.cash_in),
      cashOut: num(t.cash_out),
      totalDue: num(t.total_due),
      netProfit: mapProfit(t.net_profit),
    },
  };
}

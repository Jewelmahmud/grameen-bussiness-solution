/**
 * What is still owed to suppliers, read inside the caller's transaction. Goods sent back and debit
 * notes (unless cancelled) reduce it, besides payments and applied advances.
 */
const { assertScope } = require('../utils/businessScope');
const { round2 } = require('./purchaseRules');

const num = (v) => Number(v || 0);

/** Goods sent back and debit notes on one purchase order. */
async function orderCredits(client, scope, poUuid) {
  const { tenantUuid, businessUuid } = assertScope(scope);
  const res = await client.query(
    `SELECT
       (SELECT COALESCE(SUM(total_amount), 0) FROM purchasing.purchase_returns
        WHERE tenant_uuid = $1 AND business_uuid = $2 AND po_uuid = $3) AS returned,
       (SELECT COALESCE(SUM(amount), 0) FROM purchasing.debit_notes
        WHERE tenant_uuid = $1 AND business_uuid = $2 AND po_uuid = $3 AND status <> 'cancelled') AS debited`,
    [tenantUuid, businessUuid, poUuid],
  );
  return { returned: num(res.rows[0]?.returned), debited: num(res.rows[0]?.debited) };
}

/** Everything the business owes one supplier: opening balance and orders, less every credit. */
async function supplierOwed(client, scope, supplierUuid) {
  const { tenantUuid, businessUuid } = assertScope(scope);
  const res = await client.query(
    `SELECT
       COALESCE((SELECT opening_balance FROM purchasing.suppliers
                 WHERE tenant_uuid = $1 AND business_uuid = $2 AND supplier_uuid = $3), 0)
     + COALESCE((SELECT SUM(total_amount) FROM purchasing.purchase_orders
                 WHERE tenant_uuid = $1 AND business_uuid = $2 AND supplier_uuid = $3 AND status <> 'cancelled'), 0)
     - COALESCE((SELECT SUM(total_amount) FROM purchasing.purchase_returns
                 WHERE tenant_uuid = $1 AND business_uuid = $2 AND supplier_uuid = $3), 0)
     - COALESCE((SELECT SUM(p.amount) FROM finance.payments p
                 JOIN purchasing.purchase_orders po ON po.po_uuid = p.reference_uuid AND po.tenant_uuid = p.tenant_uuid
                 WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND po.supplier_uuid = $3
                   AND p.payment_type = 'paid' AND p.reference_type = 'purchase_order'), 0)
     - COALESCE((SELECT SUM(amount) FROM purchasing.advance_applications
                 WHERE tenant_uuid = $1 AND business_uuid = $2 AND supplier_uuid = $3), 0)
     - COALESCE((SELECT SUM(amount) FROM purchasing.debit_notes
                 WHERE tenant_uuid = $1 AND business_uuid = $2 AND supplier_uuid = $3 AND status <> 'cancelled'), 0)
     AS owed`,
    [tenantUuid, businessUuid, supplierUuid],
  );
  return Math.max(0, round2(num(res.rows[0]?.owed)));
}

/**
 * A debit note not tied to an order lowers what the supplier is owed but no single order. While there is
 * one, a payment may not go above the supplier's total. Returns that limit, or null for none.
 */
async function payableCap(client, scope, supplierUuid) {
  const { tenantUuid, businessUuid } = assertScope(scope);
  const res = await client.query(
    `SELECT COALESCE(SUM(amount), 0) AS unlinked FROM purchasing.debit_notes
     WHERE tenant_uuid = $1 AND business_uuid = $2 AND supplier_uuid = $3 AND po_uuid IS NULL AND status <> 'cancelled'`,
    [tenantUuid, businessUuid, supplierUuid],
  );
  if (!(num(res.rows[0]?.unlinked) > 0)) return null;
  return supplierOwed(client, scope, supplierUuid);
}

module.exports = { orderCredits, supplierOwed, payableCap };

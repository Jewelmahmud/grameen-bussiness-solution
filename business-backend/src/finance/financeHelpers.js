/**
 * Shared finance helpers. All of them run on the caller's transaction client.
 * They take a scope { tenantUuid, businessUuid }: each business has its own numbers and methods.
 */
const { PAYMENT_METHODS } = require('../purchasing/purchaseRules');
const { assertScope } = require('../utils/businessScope');

/**
 * Next document number for a finance table, counted under a per-business lock so two documents
 * created at once cannot get the same number. Format PREFIX-YYYYMM-####.
 */
async function nextFinanceNumber(client, scope, table, prefix) {
  const { tenantUuid, businessUuid } = assertScope(scope);
  const month = new Date().toISOString().slice(0, 7).replace('-', '');
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`finance.${table}:${tenantUuid}:${businessUuid}`]);
  const count = await client.query(
    `SELECT COUNT(*) AS cnt FROM finance.${table} WHERE tenant_uuid=$1 AND business_uuid=$2`,
    [tenantUuid, businessUuid],
  );
  return `${prefix}-${month}-${String(Number(count.rows[0].cnt) + 1).padStart(4, '0')}`;
}

/** uuid of the business's default payment method for a type (cash, mobile_banking, ...), created on first use. */
async function ensurePaymentMethod(client, scope, method) {
  const { tenantUuid, businessUuid } = assertScope(scope);
  const methodName = PAYMENT_METHODS[method];
  await client.query(
    `INSERT INTO finance.payment_methods (tenant_uuid, business_uuid, name, type)
     VALUES ($1, $2, $3, $4::finance.payment_method_type)
     ON CONFLICT (tenant_uuid, business_uuid, name) DO NOTHING`,
    [tenantUuid, businessUuid, methodName, method]
  );
  const pm = await client.query(
    `SELECT payment_method_uuid FROM finance.payment_methods WHERE tenant_uuid=$1 AND business_uuid=$2 AND name=$3`,
    [tenantUuid, businessUuid, methodName]
  );
  return pm.rows[0].payment_method_uuid;
}

module.exports = { nextFinanceNumber, ensurePaymentMethod };

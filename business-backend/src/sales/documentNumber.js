/**
 * Numbers of the documents kept in sales.orders (QTN, PRO, SO). `order_number` is unique per tenant,
 * not per business, so the count runs over the whole tenant: two businesses of one owner never get
 * the same number. Runs inside the caller's transaction, under a lock.
 */
async function nextSalesNumber(client, tenantUuid, prefix, month) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sales.orders.number:${tenantUuid}:${prefix}`]);
  const res = await client.query(
    `SELECT COALESCE(MAX(substring(order_number FROM '-([0-9]{1,9})$')::int), 0) AS last
     FROM sales.orders WHERE tenant_uuid = $1 AND order_number LIKE $2`,
    [tenantUuid, `${prefix}-%`],
  );
  return `${prefix}-${month}-${String(Number(res.rows[0]?.last || 0) + 1).padStart(4, '0')}`;
}

module.exports = { nextSalesNumber };

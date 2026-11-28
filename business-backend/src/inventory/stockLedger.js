const SecurityUtils = require('../utils/security');

/**
 * The only place that changes stock. Every change happens inside the caller's
 * transaction (`client`), updates inventory.stock and writes one row to
 * inventory.stock_movements with a signed quantity (+ in, - out) and the
 * balance after the change, so stock can always be explained from the ledger.
 */
const TYPES = Object.freeze([
  'sale', 'sale_return', 'purchase', 'purchase_return', 'adjustment',
  'transfer_in', 'transfer_out', 'opening', 'damage',
]);

function assertTarget({ tenantUuid, productUuid, warehouseUuid, variantUuid = null, type }) {
  ['tenantUuid', 'productUuid', 'warehouseUuid'].forEach((key) => {
    const value = { tenantUuid, productUuid, warehouseUuid }[key];
    if (!SecurityUtils.isValidUUID(String(value))) {
      const err = new Error(`Invalid ${key}`);
      err.statusCode = 400;
      throw err;
    }
  });
  if (variantUuid !== null && !SecurityUtils.isValidUUID(String(variantUuid))) {
    throw Object.assign(new Error('Invalid variantUuid'), { statusCode: 400 });
  }
  if (!TYPES.includes(type)) {
    throw Object.assign(new Error(`Unknown stock movement type: ${type}`), { statusCode: 400 });
  }
}

async function ensureStockRow(client, { tenantUuid, businessUuid = null, productUuid, variantUuid = null, warehouseUuid }) {
  await client.query(`
    INSERT INTO inventory.stock (tenant_uuid, business_uuid, product_uuid, variant_uuid, warehouse_uuid, quantity)
    SELECT $1, $2, $3, $4, $5, 0
    WHERE NOT EXISTS (
      SELECT 1 FROM inventory.stock
      WHERE tenant_uuid = $1 AND product_uuid = $3 AND warehouse_uuid = $5
        AND variant_uuid IS NOT DISTINCT FROM $4
    )
  `, [tenantUuid, businessUuid, productUuid, variantUuid, warehouseUuid]);
}

/**
 * Change stock by `delta` (+ in, - out).
 * @returns {Promise<{delta: number, balance: number}>}
 */
async function applyDelta(client, args) {
  const delta = Number(args.delta);
  if (typeof args.delta !== 'number' || !Number.isFinite(delta) || delta === 0) {
    throw Object.assign(new Error('Stock delta must be a non-zero number'), { statusCode: 400 });
  }
  assertTarget(args);
  const {
    tenantUuid, productUuid, warehouseUuid, variantUuid = null, type,
    referenceType = null, referenceUuid = null, notes = null, userId = null,
  } = args;

  await ensureStockRow(client, args);
  const updated = await client.query(`
    UPDATE inventory.stock
    SET quantity = quantity + $5, last_stock_update = CURRENT_TIMESTAMP
    WHERE tenant_uuid = $1 AND product_uuid = $2 AND warehouse_uuid = $3
      AND variant_uuid IS NOT DISTINCT FROM $4
    RETURNING quantity
  `, [tenantUuid, productUuid, warehouseUuid, variantUuid, delta]);
  const balance = Number(updated.rows[0] ? updated.rows[0].quantity : 0);

  await client.query(`
    INSERT INTO inventory.stock_movements (
      tenant_uuid, product_uuid, warehouse_uuid, movement_type, quantity, balance_after,
      reference_type, reference_uuid, notes, created_by_uuid
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
  `, [tenantUuid, productUuid, warehouseUuid, type, delta, balance, referenceType, referenceUuid, notes, userId]);

  return { delta, balance };
}

/** Set stock to a counted quantity; records the difference (nothing if equal). */
async function setQuantity(client, args) {
  const target = Number(args.quantity);
  if (!Number.isFinite(target) || target < 0) {
    throw Object.assign(new Error('Counted quantity must be zero or more'), { statusCode: 400 });
  }
  assertTarget(args);
  await ensureStockRow(client, args);
  const current = await client.query(`
    SELECT quantity FROM inventory.stock
    WHERE tenant_uuid = $1 AND product_uuid = $2 AND warehouse_uuid = $3
      AND variant_uuid IS NOT DISTINCT FROM $4
    FOR UPDATE
  `, [args.tenantUuid, args.productUuid, args.warehouseUuid, args.variantUuid || null]);
  const now = Number(current.rows[0] ? current.rows[0].quantity : 0);
  const delta = target - now;
  if (delta === 0) return { delta: 0, balance: now };
  return applyDelta(client, { ...args, delta });
}

/** Has this document (e.g. an order) already moved stock? Makes deductions idempotent. */
async function hasMovementsFor(client, tenantUuid, referenceType, referenceUuid) {
  const result = await client.query(`
    SELECT EXISTS (
      SELECT 1 FROM inventory.stock_movements
      WHERE tenant_uuid = $1 AND reference_type = $2 AND reference_uuid = $3
    ) AS exists
  `, [tenantUuid, referenceType, referenceUuid]);
  return Boolean(result.rows[0] && result.rows[0].exists);
}

module.exports = { TYPES, applyDelta, setQuantity, hasMovementsFor };

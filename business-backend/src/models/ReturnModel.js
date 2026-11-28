const pool = require('../config/database');
const SecurityUtils = require('../utils/security');
const StockLedger = require('../inventory/stockLedger');
const Bookkeeper = require('../finance/bookkeeper');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { isSaleType } = require('../sales/salesDocRules');
const { assertScope } = require('../utils/businessScope');

/**
 * Customer returns of a sale (sales.returns / sales.return_items).
 * pending → approved (stock back for non-damaged items, refund recorded) or rejected.
 */
const CONDITIONS = Object.freeze(['good', 'opened', 'damaged']);

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

function returnNumber() {
  const d = new Date();
  const stamp = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `RET-${stamp}-${Math.floor(10000 + Math.random() * 89999)}`;
}

function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw httpError(400, 'কমপক্ষে একটি পণ্য ফেরত দিন');
  return items.map((item, i) => {
    const productUuid = item.product_uuid || item.productUuid || item.productId;
    const quantity = Number(item.quantity);
    const condition = item.condition || 'good';
    if (!SecurityUtils.isValidUUID(String(productUuid))) throw httpError(400, `items[${i}]: অবৈধ পণ্য`);
    if (!Number.isFinite(quantity) || quantity <= 0) throw httpError(400, `items[${i}]: অবৈধ পরিমাণ`);
    if (!CONDITIONS.includes(condition)) throw httpError(400, `items[${i}]: অবৈধ অবস্থা`);
    return { productUuid, quantity, condition, reason: item.reason || null };
  });
}

async function inTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

class ReturnModel {
  static CONDITIONS = CONDITIONS;

  /** Create a pending return for a sale. Prices come from the sale. */
  static async create({ tenantUuid, businessUuid, orderUuid, userId = null, items, reason = null, notes = null }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw httpError(400, 'Invalid tenant');
    assertScope({ tenantUuid, businessUuid });
    if (!SecurityUtils.isValidUUID(String(orderUuid))) throw httpError(400, 'অবৈধ বিক্রয়');
    const wanted = validateItems(items);

    return inTransaction(async (client) => {
      const order = (await client.query(
        `SELECT order_uuid, business_uuid, warehouse_uuid, status, sale_type FROM sales.orders
         WHERE tenant_uuid = $1 AND order_uuid = $2 AND business_uuid = $3 FOR UPDATE`,
        [tenantUuid, orderUuid, businessUuid],
      )).rows[0];
      if (!order) throw httpError(404, 'বিক্রয় পাওয়া যায়নি');
      if (!isSaleType(order.sale_type)) throw httpError(400, 'এটি বিক্রয় নয়, তাই এর ফেরত নেওয়া যায় না');

      const sold = (await client.query(
        'SELECT id, product_uuid, quantity, unit_price FROM sales.order_items WHERE order_uuid = $1 ORDER BY id',
        [orderUuid],
      )).rows;
      const returned = (await client.query(
        `SELECT ri.product_uuid, SUM(ri.quantity) AS quantity
         FROM sales.return_items ri JOIN sales.returns r ON r.return_uuid = ri.return_uuid
         WHERE r.tenant_uuid = $1 AND r.order_uuid = $2 AND r.status <> 'rejected'
         GROUP BY ri.product_uuid`,
        [tenantUuid, orderUuid],
      )).rows;

      // Quantity of each product already returned (earlier returns + earlier lines of this one).
      const used = new Map(returned.map((r) => [r.product_uuid, Number(r.quantity)]));
      const lines = wanted.map((item) => {
        const soldLine = sold.find((s) => s.product_uuid === item.productUuid);
        if (!soldLine) throw httpError(400, 'এই পণ্যটি এই বিক্রয়ে ছিল না');
        const already = used.get(item.productUuid) || 0;
        used.set(item.productUuid, already + item.quantity);
        if (already + item.quantity > Number(soldLine.quantity)) {
          throw httpError(400, `বিক্রি হওয়া পরিমাণের বেশি ফেরত দেওয়া যাবে না (সর্বোচ্চ ${Number(soldLine.quantity) - already})`);
        }
        const unitPrice = Number(soldLine.unit_price);
        const total = Math.round(unitPrice * item.quantity * 100) / 100;
        return { ...item, orderItemId: soldLine.id, unitPrice, total };
      });
      const total = lines.reduce((sum, l) => sum + l.total, 0);

      const created = (await client.query(
        `INSERT INTO sales.returns (
           tenant_uuid, return_number, order_uuid, warehouse_uuid, return_date, reason,
           subtotal, total_amount, notes, created_by_uuid, status, business_uuid
         ) VALUES ($1, $2, $3, $4, $9::date, $5, $6, $6, $7, $8, 'pending', $10)
         RETURNING return_uuid, return_number, status, total_amount, created_at`,
        [tenantUuid, returnNumber(), orderUuid, order.warehouse_uuid, reason, total, notes, userId, todayInDhaka(), businessUuid],
      )).rows[0];

      for (const line of lines) {
        // eslint-disable-next-line no-await-in-loop
        await client.query(
          `INSERT INTO sales.return_items (
             return_uuid, order_item_id, product_uuid, quantity, unit_price, subtotal, total, reason, condition
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [created.return_uuid, line.orderItemId, line.productUuid, line.quantity, line.unitPrice, line.total, line.total, line.reason, line.condition],
        );
      }
      return { ...created, total_amount: Number(created.total_amount) };
    });
  }

  static async _lockPending(client, scope, returnUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(returnUuid))) throw httpError(400, 'অবৈধ ফেরত');
    const row = (await client.query(
      'SELECT r.* FROM sales.returns r WHERE r.tenant_uuid = $1 AND r.return_uuid = $2 AND r.business_uuid = $3 FOR UPDATE',
      [tenantUuid, returnUuid, businessUuid],
    )).rows[0];
    if (!row) throw httpError(404, 'ফেরত পাওয়া যায়নি');
    if (row.status !== 'pending') throw httpError(409, 'এই ফেরত আগেই নিষ্পত্তি হয়েছে');
    return row;
  }

  /** Approve: non-damaged items go back into stock, the refund is recorded. */
  static async approve({ tenantUuid, businessUuid, returnUuid, userId = null }) {
    const scope = assertScope({ tenantUuid, businessUuid });
    return inTransaction(async (client) => {
      const ret = await ReturnModel._lockPending(client, scope, returnUuid);
      const items = (await client.query(
        'SELECT product_uuid, quantity, condition FROM sales.return_items WHERE return_uuid = $1 ORDER BY id',
        [returnUuid],
      )).rows;

      // Returned units leave the customer (damaged ones too): their warranties end, freeing the IMEI.
      // Returns do not record which serial came back, so the newest active warranties of that line are voided.
      for (const item of items) {
        const units = Math.floor(Number(item.quantity));
        if (units > 0) {
          // eslint-disable-next-line no-await-in-loop
          await client.query(
            `UPDATE warranty.warranties SET status = 'void', updated_at = CURRENT_TIMESTAMP
             WHERE id IN (
               SELECT id FROM warranty.warranties
               WHERE tenant_uuid = $1 AND order_uuid = $2 AND product_uuid = $3 AND status = 'active'
               ORDER BY id DESC LIMIT $4)`,
            [tenantUuid, ret.order_uuid, item.product_uuid, units],
          );
        }
      }

      for (const item of items.filter((i) => i.condition !== 'damaged')) {
        // eslint-disable-next-line no-await-in-loop
        await StockLedger.applyDelta(client, {
          tenantUuid,
          businessUuid,
          productUuid: item.product_uuid,
          warehouseUuid: ret.warehouse_uuid,
          delta: Number(item.quantity),
          type: 'sale_return',
          referenceType: 'return',
          referenceUuid: returnUuid,
          userId,
        });
      }

      const approved = (await client.query(
        `UPDATE sales.returns
         SET status = $3, approved_by_uuid = $4, refund_amount = total_amount, updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $1 AND return_uuid = $2 AND business_uuid = $5
         RETURNING *`,
        [tenantUuid, returnUuid, 'approved', userId, businessUuid],
      )).rows[0];

      // The refund goes into the books in the same transaction (only for tenants with accounting).
      await Bookkeeper.recordSaleRefund(client, scope, { ret: approved, items, userId });
      return approved;
    });
  }

  static async reject({ tenantUuid, businessUuid, returnUuid, userId = null }) {
    const scope = assertScope({ tenantUuid, businessUuid });
    return inTransaction(async (client) => {
      await ReturnModel._lockPending(client, scope, returnUuid);
      return (await client.query(
        `UPDATE sales.returns
         SET status = $3, approved_by_uuid = $4, refund_amount = 0, updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $1 AND return_uuid = $2 AND business_uuid = $5
         RETURNING *`,
        [tenantUuid, returnUuid, 'rejected', userId, businessUuid],
      )).rows[0];
    });
  }

  static async list({ tenantUuid, businessUuid, limit = 50, offset = 0 }) {
    assertScope({ tenantUuid, businessUuid });
    const result = await pool.query(
      `SELECT r.return_uuid, r.return_number, r.return_date::text AS return_date, r.status, r.reason, r.notes,
              r.total_amount, r.refund_amount, r.created_at,
              o.order_number, o.order_uuid,
              COALESCE(json_agg(json_build_object(
                'product_uuid', ri.product_uuid, 'name', p.name, 'quantity', ri.quantity,
                'unit_price', ri.unit_price, 'total', ri.total, 'condition', ri.condition
              ) ORDER BY ri.id) FILTER (WHERE ri.id IS NOT NULL), '[]') AS items
       FROM sales.returns r
       JOIN sales.orders o ON o.order_uuid = r.order_uuid
       LEFT JOIN sales.return_items ri ON ri.return_uuid = r.return_uuid
       LEFT JOIN catalog.products p ON p.product_uuid = ri.product_uuid
       WHERE r.tenant_uuid = $1 AND r.business_uuid = $4
       GROUP BY r.id, o.order_number, o.order_uuid
       ORDER BY r.created_at DESC
       LIMIT $2 OFFSET $3`,
      [tenantUuid, Math.min(Number(limit) || 50, 200), Number(offset) || 0, businessUuid],
    );
    return result.rows;
  }
}

module.exports = ReturnModel;

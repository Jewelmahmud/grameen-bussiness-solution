const crypto = require('crypto');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const num = (v) => Number(v || 0);
const NAME = `NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '')`;

const HEADER = `g.grn_uuid, g.grn_number, g.received_date::text AS received_date, g.challan_number, g.note, g.created_at,
  g.po_uuid, po.po_number, s.name AS supplier_name, s.phone AS supplier_phone, w.name AS warehouse_name,
  ${NAME} AS received_by_name`;

const JOINS = `FROM purchasing.goods_receipts g
  JOIN purchasing.purchase_orders po ON po.po_uuid = g.po_uuid AND po.tenant_uuid = g.tenant_uuid
  LEFT JOIN purchasing.suppliers s ON s.supplier_uuid = g.supplier_uuid AND s.tenant_uuid = g.tenant_uuid
  LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = g.warehouse_uuid AND w.tenant_uuid = g.tenant_uuid
  LEFT JOIN core.user_cache uc ON uc.user_uuid = g.received_by_uuid`;

/** Goods received notes: one per delivery against a purchase order, per business. */
class GoodsReceiptModel {
  /**
   * Write the note inside the receiving transaction. `number` is counted by the caller under its lock.
   * @param plan from documentRules.planReceipt
   */
  async writeIn(client, scope, { number, po, plan, userId = null }) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const grnUuid = crypto.randomUUID();
    await client.query(
      `INSERT INTO purchasing.goods_receipts
         (grn_uuid, tenant_uuid, business_uuid, grn_number, po_uuid, supplier_uuid, warehouse_uuid,
          received_date, challan_number, note, received_by_uuid)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10, $11)`,
      [grnUuid, tenantUuid, businessUuid, number, po.po_uuid, po.supplier_uuid, po.warehouse_uuid,
        plan.receivedDate, plan.challanNumber, plan.note, userId],
    );
    for (const line of plan.lines) {
      // eslint-disable-next-line no-await-in-loop
      await client.query(
        `INSERT INTO purchasing.goods_receipt_items
           (grn_uuid, product_uuid, variant_uuid, received_quantity, rejected_quantity, reject_reason)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [grnUuid, line.productUuid, line.variantUuid, line.received, line.rejected, line.reason],
      );
    }
    return { grn_uuid: grnUuid, grn_number: number };
  }

  async list(scope, { po_uuid: poUuid, limit = 100 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    let filter = '';
    if (poUuid) {
      if (!SecurityUtils.isValidUUID(String(poUuid))) throw fail(400, 'অবৈধ ক্রয় আদেশ আইডি');
      params.push(poUuid);
      filter = `AND g.po_uuid = $${params.length}`;
    }
    params.push(Math.min(Math.max(Number(limit) || 100, 1), 200));
    const res = await SafeQuery.execute(
      `SELECT ${HEADER},
              (SELECT COALESCE(SUM(i.received_quantity), 0) FROM purchasing.goods_receipt_items i WHERE i.grn_uuid = g.grn_uuid) AS received_total,
              (SELECT COALESCE(SUM(i.rejected_quantity), 0) FROM purchasing.goods_receipt_items i WHERE i.grn_uuid = g.grn_uuid) AS rejected_total
       ${JOINS}
       WHERE g.tenant_uuid = $1 AND g.business_uuid = $2 ${filter}
       ORDER BY g.received_date DESC, g.id DESC
       LIMIT $${params.length}`,
      params,
    );
    return res.rows.map((r) => ({ ...r, received_total: num(r.received_total), rejected_total: num(r.rejected_total) }));
  }

  async get(scope, grnUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(grnUuid || ''))) throw fail(400, 'অবৈধ গ্রহণ রশিদ আইডি');
    const key = [tenantUuid, businessUuid, grnUuid];
    const found = await SafeQuery.execute(
      `SELECT ${HEADER} ${JOINS} WHERE g.tenant_uuid = $1 AND g.business_uuid = $2 AND g.grn_uuid = $3`,
      key,
    );
    if (!found.rows[0]) throw fail(404, 'পণ্য গ্রহণ রশিদ পাওয়া যায়নি');
    const items = await SafeQuery.execute(
      `SELECT i.product_uuid, i.variant_uuid, p.name AS product_name, p.sku, v.variant_name,
              i.received_quantity, i.rejected_quantity, i.reject_reason
       FROM purchasing.goods_receipt_items i
       JOIN purchasing.goods_receipts g ON g.grn_uuid = i.grn_uuid
       LEFT JOIN catalog.products p ON p.product_uuid = i.product_uuid AND p.tenant_uuid = g.tenant_uuid
       LEFT JOIN catalog.product_variants v ON v.variant_uuid = i.variant_uuid
       WHERE g.tenant_uuid = $1 AND g.business_uuid = $2 AND g.grn_uuid = $3
       ORDER BY i.id`,
      key,
    );
    return {
      ...found.rows[0],
      items: items.rows.map((r) => ({
        ...r, received_quantity: num(r.received_quantity), rejected_quantity: num(r.rejected_quantity),
      })),
    };
  }
}

module.exports = new GoodsReceiptModel();

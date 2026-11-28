const crypto = require('crypto');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const PurchasingModel = require('./PurchasingModel');
const rules = require('../purchasing/documentRules');
const { assertScope } = require('../utils/businessScope');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const num = (v) => Number(v || 0);
const personName = (alias) => `NULLIF(concat_ws(' ', ${alias}.first_name, ${alias}.last_name), '')`;

const checkId = (id) => {
  if (!SecurityUtils.isValidUUID(String(id || ''))) throw fail(400, 'অবৈধ চাহিদাপত্র আইডি');
};

const HEADER = `r.requisition_uuid, r.requisition_number, r.status, r.warehouse_uuid, w.name AS warehouse_name,
  r.needed_by::text AS needed_by, r.note, r.decision_note, r.created_at, r.decided_at, r.requested_by_uuid,
  ${personName('asked')} AS requested_by_name, ${personName('decided')} AS decided_by_name, r.po_uuid, po.po_number`;

const JOINS = `FROM purchasing.requisitions r
  LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = r.warehouse_uuid AND w.tenant_uuid = r.tenant_uuid
  LEFT JOIN core.user_cache asked ON asked.user_uuid = r.requested_by_uuid
  LEFT JOIN core.user_cache decided ON decided.user_uuid = r.decided_by_uuid
  LEFT JOIN purchasing.purchase_orders po ON po.po_uuid = r.po_uuid AND po.tenant_uuid = r.tenant_uuid`;

/** Purchase requisitions: a request to buy, decided by an approver, turned into a purchase order. */
class PurchaseRequisitionModel {
  async list(scope, { status, limit = 100 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    let filter = '';
    if (status) { params.push(String(status)); filter = `AND r.status = $${params.length}`; }
    params.push(Math.min(Math.max(Number(limit) || 100, 1), 200));
    const res = await SafeQuery.execute(
      `SELECT ${HEADER},
              (SELECT COUNT(*) FROM purchasing.requisition_items i WHERE i.requisition_uuid = r.requisition_uuid) AS item_count
       ${JOINS}
       WHERE r.tenant_uuid = $1 AND r.business_uuid = $2 ${filter}
       ORDER BY r.id DESC
       LIMIT $${params.length}`,
      params,
    );
    return res.rows.map((r) => ({ ...r, item_count: num(r.item_count) }));
  }

  async get(scope, requisitionUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    checkId(requisitionUuid);
    const key = [tenantUuid, businessUuid, requisitionUuid];
    const found = await SafeQuery.execute(
      `SELECT ${HEADER} ${JOINS} WHERE r.tenant_uuid = $1 AND r.business_uuid = $2 AND r.requisition_uuid = $3`,
      key,
    );
    if (!found.rows[0]) throw fail(404, 'চাহিদাপত্র পাওয়া যায়নি');
    const items = await SafeQuery.execute(
      `SELECT i.product_uuid, i.variant_uuid, p.name AS product_name, p.sku, v.variant_name, i.quantity, i.note,
              COALESCE(v.cost_price, p.cost_price, 0) AS cost_price
       FROM purchasing.requisition_items i
       JOIN purchasing.requisitions r ON r.requisition_uuid = i.requisition_uuid
       LEFT JOIN catalog.products p ON p.product_uuid = i.product_uuid AND p.tenant_uuid = r.tenant_uuid
       LEFT JOIN catalog.product_variants v ON v.variant_uuid = i.variant_uuid
       WHERE r.tenant_uuid = $1 AND r.business_uuid = $2 AND r.requisition_uuid = $3
       ORDER BY i.id`,
      key,
    );
    return {
      ...found.rows[0],
      items: items.rows.map((r) => ({ ...r, quantity: num(r.quantity), cost_price: num(r.cost_price) })),
    };
  }

  async create(scope, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = rules.planRequisition(body);
    return SafeQuery.transaction(async (client) => {
      await this._assertLines(client, scope, plan.items);
      if (plan.warehouseUuid) await PurchasingModel._assertWarehouse(client, scope, plan.warehouseUuid);
      const number = await PurchasingModel._nextNumber(client, scope, 'requisitions', 'REQ');
      const requisitionUuid = crypto.randomUUID();
      await client.query(
        `INSERT INTO purchasing.requisitions
           (requisition_uuid, tenant_uuid, business_uuid, requisition_number, warehouse_uuid, needed_by, note, requested_by_uuid)
         VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8)`,
        [requisitionUuid, tenantUuid, businessUuid, number, plan.warehouseUuid, plan.neededBy, plan.note, userId],
      );
      for (const line of plan.items) {
        // eslint-disable-next-line no-await-in-loop
        await client.query(
          `INSERT INTO purchasing.requisition_items (requisition_uuid, product_uuid, variant_uuid, quantity, note)
           VALUES ($1, $2, $3, $4, $5)`,
          [requisitionUuid, line.productUuid, line.variantUuid, line.quantity, line.note],
        );
      }
      return { requisition_uuid: requisitionUuid, requisition_number: number, status: 'pending' };
    });
  }

  /** Every product belongs to this business, and every variant to its product. */
  async _assertLines(client, scope, items) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const products = [...new Set(items.map((i) => i.productUuid))];
    const known = await client.query(
      `SELECT product_uuid FROM catalog.products WHERE tenant_uuid=$1 AND product_uuid = ANY($2::uuid[]) AND business_uuid=$3`,
      [tenantUuid, products, businessUuid],
    );
    if (known.rows.length !== products.length) throw fail(400, 'কোনো পণ্য পাওয়া যায়নি');
    const variants = items.filter((i) => i.variantUuid);
    if (!variants.length) return;
    const found = await client.query(
      `SELECT variant_uuid, product_uuid FROM catalog.product_variants WHERE variant_uuid = ANY($1::uuid[])`,
      [variants.map((i) => i.variantUuid)],
    );
    const productOf = new Map(found.rows.map((r) => [r.variant_uuid, r.product_uuid]));
    if (variants.some((i) => productOf.get(i.variantUuid) !== i.productUuid)) throw fail(400, 'ভ্যারিয়েন্টটি এই পণ্যের নয়');
  }

  /** Approve, reject or cancel a pending requisition. */
  async decide(scope, requisitionUuid, status, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    checkId(requisitionUuid);
    const note = rules.optionalText(body.note, 1000, 'সিদ্ধান্তের কারণ');
    const key = [tenantUuid, businessUuid, requisitionUuid];
    return SafeQuery.transaction(async (client) => {
      rules.checkDecision(await this._lockStatus(client, key), status);
      await client.query(
        `UPDATE purchasing.requisitions
         SET status = $1, decided_by_uuid = $2, decision_note = $3, decided_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $4 AND business_uuid = $5 AND requisition_uuid = $6`,
        [status, userId, note, ...key],
      );
      return { requisition_uuid: requisitionUuid, status };
    });
  }

  async _lockStatus(client, key) {
    const res = await client.query(
      `SELECT status FROM purchasing.requisitions
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND requisition_uuid = $3 FOR UPDATE`,
      key,
    );
    if (!res.rows[0]) throw fail(404, 'চাহিদাপত্র পাওয়া যায়নি');
    return res.rows[0].status;
  }

  /**
   * Make the purchase order for an approved requisition: its quantities, the buyer's supplier and
   * unit costs. The order and the "converted" mark are written in one transaction.
   */
  async convert(scope, requisitionUuid, body = {}, userId = null, { actor = null } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const requisition = await this.get(scope, requisitionUuid);
    const notApproved = () => fail(409, 'শুধু অনুমোদিত চাহিদাপত্র থেকে ক্রয় আদেশ করা যায়');
    if (requisition.status !== 'approved') throw notApproved();

    const warehouseUuid = body.warehouse_uuid || requisition.warehouse_uuid;
    if (!warehouseUuid) throw fail(400, 'গুদাম বেছে নিন (warehouse_uuid)');
    const keyOf = (i) => `${i.product_uuid}:${i.variant_uuid || ''}`;
    const costs = new Map((Array.isArray(body.items) ? body.items : []).map((i) => [keyOf(i || {}), i?.unit_cost]));
    const items = requisition.items.map((line) => {
      const cost = costs.get(keyOf(line));
      if (cost === undefined || cost === null || cost === '' || !(Number(cost) >= 0)) {
        throw fail(400, 'প্রতিটি পণ্যের ক্রয়মূল্য দিন (unit_cost)');
      }
      return { product_uuid: line.product_uuid, variant_uuid: line.variant_uuid || null, quantity: line.quantity, unit_cost: Number(cost) };
    });
    const reference = `চাহিদাপত্র ${requisition.requisition_number}`;

    // Only these fields go to the order: an up-front payment is not taken here.
    const order = await PurchasingModel.createPurchaseOrder(scope, {
      supplier_uuid: body.supplier_uuid,
      warehouse_uuid: warehouseUuid,
      purchase_date: body.purchase_date,
      due_date: body.due_date,
      expected_delivery_date: body.expected_delivery_date,
      discount_amount: body.discount_amount,
      shipping_cost: body.shipping_cost,
      other_cost: body.other_cost,
      notes: [reference, String(body.notes || '').trim()].filter(Boolean).join(' — '),
      items,
    }, userId, {
      actor,
      onCreated: async (client, po) => {
        const key = [tenantUuid, businessUuid, requisitionUuid];
        if ((await this._lockStatus(client, key)) !== 'approved') throw notApproved();
        await client.query(
          `UPDATE purchasing.requisitions SET status = 'converted', po_uuid = $1, updated_at = CURRENT_TIMESTAMP
           WHERE tenant_uuid = $2 AND business_uuid = $3 AND requisition_uuid = $4`,
          [po.po_uuid, ...key],
        );
      },
    });
    return { requisition_uuid: requisitionUuid, status: 'converted', order };
  }
}

module.exports = new PurchaseRequisitionModel();

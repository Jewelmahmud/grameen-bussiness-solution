/**
 * Sales orders: confirmed customer orders kept in sales.orders (sale_type 'sales_order'). An order moves
 * no stock, money or books. Each delivery makes a sale for the delivered goods and writes its challan in
 * one transaction. Status: pending (open or partly delivered), confirmed (delivered), cancelled.
 */
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka, isIsoDate } = require('../warranty/warrantyRules');
const { planOrderDelivery, deliveryState } = require('../sales/salesOrderRules');
const { stillValidSalesperson } = require('../sales/salespersons');
const SaleModel = require('./SaleModel');
const SalesDocModel = require('./SalesDocModel');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const num = (v) => Number(v || 0);
const text = (v, max) => (v ? SecurityUtils.sanitizeString(String(v), { maxLength: max }) || null : null);
const assertId = (uuid) => { if (!SecurityUtils.isValidUUID(String(uuid || ''))) throw fail(400, 'অবৈধ অর্ডার আইডি'); };

const CUSTOMER = `NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS customer_name, uc.phone AS customer_phone`;
const ORDERED_QTY = `(SELECT COALESCE(SUM(oi.quantity), 0) FROM sales.order_items oi WHERE oi.order_uuid = o.order_uuid)`;
const DELIVERED_QTY = `(SELECT COALESCE(SUM(dci.quantity), 0) FROM sales.delivery_challan_items dci
   JOIN sales.delivery_challans dc ON dc.challan_uuid = dci.challan_uuid WHERE dc.order_uuid = o.order_uuid)`;

const shape = (row) => {
  const ordered = num(row.ordered_quantity);
  const delivered = num(row.delivered_quantity);
  return { ...row, ordered_quantity: ordered, delivered_quantity: delivered, state: deliveryState(row.status, ordered, delivered) };
};

class SalesOrderModel {
  static async list(scope, { limit = 100, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT o.order_uuid, o.order_number, o.order_date::text AS order_date, o.status::text AS status,
              o.total_amount, o.customer_uuid, o.salesperson_name, ${CUSTOMER},
              ${ORDERED_QTY} AS ordered_quantity, ${DELIVERED_QTY} AS delivered_quantity
       FROM sales.orders o
       LEFT JOIN core.user_cache uc ON uc.user_uuid = o.customer_uuid
       WHERE o.tenant_uuid = $1 AND o.business_uuid = $2 AND o.sale_type = 'sales_order'
       ORDER BY o.created_at DESC
       LIMIT $3 OFFSET $4`,
      [tenantUuid, businessUuid, Math.min(Number(limit) || 100, 200), Number(offset) || 0],
    );
    return res.rows.map(shape);
  }

  /** One order with what is left per product and the deliveries made. */
  static async get(scope, orderUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    assertId(orderUuid);
    const key = [tenantUuid, businessUuid, orderUuid];
    const found = await SafeQuery.execute(
      `SELECT o.order_uuid, o.order_number, o.order_date::text AS order_date, o.status::text AS status,
              o.subtotal, o.discount_amount, o.tax_amount, o.total_amount, o.notes, o.warehouse_uuid,
              o.customer_uuid, o.salesperson_uuid, o.salesperson_name, ${CUSTOMER}
       FROM sales.orders o
       LEFT JOIN core.user_cache uc ON uc.user_uuid = o.customer_uuid
       WHERE o.tenant_uuid = $1 AND o.business_uuid = $2 AND o.order_uuid = $3 AND o.sale_type = 'sales_order'`,
      key,
    );
    const order = found.rows[0];
    if (!order) throw fail(404, 'সেলস অর্ডার পাওয়া যায়নি');
    const [items, challans] = await Promise.all([
      SafeQuery.execute(
        `SELECT oi.product_uuid, p.name AS product_name, p.requires_serial, SUM(oi.quantity) AS ordered_quantity,
                COALESCE((SELECT SUM(dci.quantity) FROM sales.delivery_challan_items dci
                          JOIN sales.delivery_challans dc ON dc.challan_uuid = dci.challan_uuid
                          WHERE dc.order_uuid = $1 AND dci.product_uuid = oi.product_uuid), 0) AS delivered_quantity
         FROM sales.order_items oi
         LEFT JOIN catalog.products p ON p.product_uuid = oi.product_uuid
         WHERE oi.order_uuid = $1
         GROUP BY oi.product_uuid, p.name, p.requires_serial
         ORDER BY MIN(oi.id)`,
        [orderUuid],
      ),
      SafeQuery.execute(
        `SELECT dc.challan_uuid, dc.challan_number, dc.delivery_date::text AS delivery_date, dc.driver_name,
                dc.vehicle_number, dc.delivery_address, s.order_number AS sale_number, s.total_amount AS sale_total,
                COALESCE(json_agg(json_build_object('product_name', dci.product_name, 'quantity', dci.quantity))
                         FILTER (WHERE dci.item_uuid IS NOT NULL), '[]'::json) AS items
         FROM sales.delivery_challans dc
         LEFT JOIN sales.delivery_challan_items dci ON dci.challan_uuid = dc.challan_uuid
         LEFT JOIN sales.orders s ON s.order_uuid = dc.sale_order_uuid
         WHERE dc.tenant_uuid = $1 AND dc.business_uuid = $2 AND dc.order_uuid = $3
         GROUP BY dc.challan_uuid, s.order_number, s.total_amount
         ORDER BY dc.created_at`,
        key,
      ),
    ]);
    const lines = items.rows.map((r) => {
      const ordered = num(r.ordered_quantity);
      const delivered = num(r.delivered_quantity);
      return { ...r, ordered_quantity: ordered, delivered_quantity: delivered, remaining_quantity: Math.max(0, ordered - delivered) };
    });
    const total = (key2) => lines.reduce((s, l) => s + l[key2], 0);
    return {
      order: { ...order, state: deliveryState(order.status, total('ordered_quantity'), total('delivered_quantity')) },
      items: lines,
      deliveries: challans.rows,
    };
  }

  static async create(scope, data = {}, userId = null) {
    assertScope(scope);
    return SafeQuery.transaction((client) => SalesDocModel.writeDocumentIn(client, scope, {
      saleType: 'sales_order', prefix: 'SO', data, userId,
    }));
  }

  /** An open quotation becomes a sales order with the same lines; the quotation is closed. */
  static async fromQuotation(scope, quotationUuid, userId = null) {
    assertScope(scope);
    return SafeQuery.transaction(async (client) => {
      const { quotation, items } = await SalesDocModel.openQuotationIn(client, scope, quotationUuid);
      const salesperson = await stillValidSalesperson(client, scope, quotation.salesperson_uuid);
      const order = await SalesDocModel.writeDocumentIn(client, scope, {
        saleType: 'sales_order',
        prefix: 'SO',
        userId,
        sourceOrderUuid: quotationUuid,
        data: {
          items,
          discount_amount: num(quotation.discount_amount),
          tax_amount: num(quotation.tax_amount),
          customer_uuid: quotation.customer_uuid,
          warehouse_uuid: quotation.warehouse_uuid,
          salesperson_uuid: salesperson,
          notes: `কোটেশন ${quotation.order_number} থেকে`,
        },
      });
      await SalesDocModel.closeQuotationIn(client, scope, quotationUuid);
      return order;
    });
  }

  static async _lock(client, scope, orderUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await client.query(
      `SELECT order_uuid, order_number, warehouse_uuid, customer_uuid, salesperson_uuid, discount_amount,
              tax_amount, total_amount, status::text AS status
       FROM sales.orders
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND order_uuid = $3 AND sale_type = 'sales_order'
       FOR UPDATE`,
      [tenantUuid, businessUuid, orderUuid],
    );
    const order = res.rows[0];
    if (!order) throw fail(404, 'সেলস অর্ডার পাওয়া যায়নি');
    if (order.status === 'cancelled') throw fail(409, 'এই অর্ডার বাতিল করা হয়েছে');
    if (order.status !== 'pending') throw fail(409, 'এই অর্ডারের সব পণ্য ডেলিভারি হয়ে গেছে');
    return order;
  }

  /** Delivers part or all of an order: the sale (stock, money or due, books) and its challan. */
  static async deliver(scope, orderUuid, data = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    assertId(orderUuid);
    const deliveryDate = data.delivery_date ? String(data.delivery_date).slice(0, 10) : todayInDhaka();
    if (!isIsoDate(deliveryDate)) throw fail(400, 'ডেলিভারির তারিখ অবৈধ (delivery_date)');

    return SafeQuery.transaction(async (client) => {
      const order = await SalesOrderModel._lock(client, scope, orderUuid);
      const lines = await client.query(
        `SELECT oi.product_uuid, COALESCE(p.name, 'পণ্য') AS product_name, oi.quantity, oi.unit_price, oi.discount_amount
         FROM sales.order_items oi
         LEFT JOIN catalog.products p ON p.product_uuid = oi.product_uuid
         WHERE oi.order_uuid = $1 ORDER BY oi.id`,
        [orderUuid],
      );
      const before = await client.query(
        `SELECT dci.product_uuid, COALESCE(SUM(dci.quantity), 0) AS qty
         FROM sales.delivery_challan_items dci
         JOIN sales.delivery_challans dc ON dc.challan_uuid = dci.challan_uuid
         WHERE dc.order_uuid = $1
         GROUP BY dci.product_uuid`,
        [orderUuid],
      );
      const delivered = Object.fromEntries(before.rows.map((r) => [String(r.product_uuid), num(r.qty)]));
      const plan = planOrderDelivery({ order, lines: lines.rows, delivered, requested: data.items });

      const sale = await SaleModel.createOrderIn(client, {
        tenantUuid,
        businessUuid,
        userId,
        warehouseUuid: data.warehouse_uuid || order.warehouse_uuid,
        items: plan.items,
        discountAmount: plan.discountAmount,
        taxAmount: plan.taxAmount,
        paymentMethod: data.payment_method || 'cash',
        status: 'completed',
        saleType: 'pos',
        customerId: order.customer_uuid || null,
        dueDate: data.due_date || null,
        salespersonUuid: await stillValidSalesperson(client, scope, order.salesperson_uuid),
        notes: `অর্ডার ${order.order_number} থেকে ডেলিভারি`,
        deductInventory: true,
        channel: 'store',
        sourceOrderUuid: orderUuid,
      });

      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sales.delivery_challans:${tenantUuid}:${businessUuid}`]);
      const count = await client.query(
        'SELECT COUNT(*) AS cnt FROM sales.delivery_challans WHERE tenant_uuid = $1 AND business_uuid = $2',
        [tenantUuid, businessUuid],
      );
      const number = `CHN-${todayInDhaka().slice(0, 7).replace('-', '')}-${String(num(count.rows[0]?.cnt) + 1).padStart(4, '0')}`;
      const challan = (await client.query(
        `INSERT INTO sales.delivery_challans
           (tenant_uuid, business_uuid, order_uuid, sale_order_uuid, challan_number, delivery_date,
            driver_name, vehicle_number, delivery_address, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10,$11)
         RETURNING challan_uuid, challan_number, delivery_date::text AS delivery_date`,
        [
          tenantUuid, businessUuid, orderUuid, sale.order_uuid, number, deliveryDate,
          text(data.driver_name, 150), text(data.vehicle_number, 80), text(data.delivery_address, 500), text(data.notes, 1000),
          userId || null,
        ],
      )).rows[0];
      for (const item of plan.challanItems) {
        // eslint-disable-next-line no-await-in-loop
        await client.query(
          `INSERT INTO sales.delivery_challan_items (challan_uuid, product_uuid, product_name, quantity)
           VALUES ($1,$2,$3,$4)`,
          [challan.challan_uuid, item.product_uuid, item.product_name, item.quantity],
        );
      }
      if (plan.complete) {
        await client.query(
          `UPDATE sales.orders SET status = 'confirmed', updated_at = CURRENT_TIMESTAMP
           WHERE tenant_uuid = $1 AND business_uuid = $2 AND order_uuid = $3`,
          [tenantUuid, businessUuid, orderUuid],
        );
      }
      return {
        sale: { order_uuid: sale.order_uuid, order_number: sale.order_number, total_amount: num(sale.total_amount) },
        challan,
        complete: plan.complete,
      };
    });
  }

  /** Cancels what has not been delivered; sales already made stay. */
  static async cancel(scope, orderUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    assertId(orderUuid);
    return SafeQuery.transaction(async (client) => {
      await SalesOrderModel._lock(client, scope, orderUuid);
      await client.query(
        `UPDATE sales.orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND order_uuid = $3`,
        [tenantUuid, businessUuid, orderUuid],
      );
      return { order_uuid: orderUuid, status: 'cancelled' };
    });
  }
}

module.exports = SalesOrderModel;

const pool = require('../config/database');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { computeTotals } = require('../sales/saleTotals');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { isRealDate } = require('../finance/expenseRules');
const { buildChallanDocument, planPartialDelivery, isSaleType } = require('../sales/salesDocRules');
const { nextSalesNumber } = require('../sales/documentNumber');
const { resolveSalesperson, stillValidSalesperson } = require('../sales/salespersons');
const { withSerials } = require('../sales/salesOrderRules');
const SaleModel = require('./SaleModel');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

class SalesDocModel {
  /**
   * The customer, warehouse and products a document points at must belong to this business.
   * Runs on the caller's transaction client. Returns the warehouse to use (the chosen or primary one).
   */
  static async assertDocumentParties(client, scope, { items, customerUuid = null, warehouseUuid = null }) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const isId = (v) => SecurityUtils.isValidUUID(String(v));

    if (customerUuid) {
      const found = isId(customerUuid) && (await client.query(
        `SELECT user_uuid FROM sales.tenant_customers
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND user_uuid = $3`,
        [tenantUuid, businessUuid, customerUuid],
      )).rows[0];
      if (!found) throw fail(404, 'গ্রাহক পাওয়া যায়নি');
    }

    let warehouse = warehouseUuid || null;
    if (warehouse) {
      const found = isId(warehouse) && (await client.query(
        `SELECT warehouse_uuid FROM inventory.warehouses
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND warehouse_uuid = $3 LIMIT 1`,
        [tenantUuid, businessUuid, warehouse],
      )).rows[0];
      if (!found) throw fail(404, 'নির্বাচিত গুদাম পাওয়া যায়নি');
    } else {
      const primary = await client.query(
        `SELECT warehouse_uuid FROM inventory.warehouses
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true
         ORDER BY is_primary DESC NULLS LAST, created_at ASC LIMIT 1`,
        [tenantUuid, businessUuid],
      );
      warehouse = primary.rows[0]?.warehouse_uuid || null;
    }

    const productIds = [...new Set(items.map((i) => i.productId))];
    const products = await client.query(
      `SELECT product_uuid FROM catalog.products
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND product_uuid = ANY($3::uuid[])`,
      [tenantUuid, businessUuid, productIds],
    );
    if (products.rows.length < productIds.length) throw fail(404, 'এক বা একাধিক পণ্য এই ব্যবসায় পাওয়া যায়নি');
    return warehouse;
  }

  /**
   * A document kept in sales.orders that sells nothing (quotation, proforma, sales order): no stock,
   * money or books. Runs on the caller's transaction client.
   */
  static async writeDocumentIn(client, scope, { saleType, prefix, data = {}, userId = null, sourceOrderUuid = null }) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const rawItems = Array.isArray(data.items) ? data.items : [];
    if (!rawItems.length) throw fail(400, 'কমপক্ষে একটি আইটেম যোগ করুন');
    const items = rawItems.map((it, i) => SaleModel.normalizeItem(it, i));
    const discountAmount = Number(data.discount_amount ?? data.discountAmount ?? 0) || 0;
    const taxAmount = Number(data.tax_amount ?? data.taxAmount ?? 0) || 0;
    const { subtotal, total } = computeTotals({ items, discountAmount, taxAmount });
    const customerUuid = data.customer_uuid || null;

    const warehouseUuid = await SalesDocModel.assertDocumentParties(client, scope, {
      items, customerUuid, warehouseUuid: data.warehouse_uuid || null,
    });
    const salesperson = await resolveSalesperson(client, scope, data.salesperson_uuid);
    const date = String(data.order_date || data.quote_date || todayInDhaka()).slice(0, 10);
    if (!isRealDate(date)) throw fail(400, 'তারিখ অবৈধ (order_date)');
    const number = await nextSalesNumber(client, tenantUuid, prefix, todayInDhaka().slice(0, 7).replace('-', ''));

    const res = await client.query(
      `INSERT INTO sales.orders
         (tenant_uuid, business_uuid, order_number, user_uuid, warehouse_uuid,
          order_date, sale_type, subtotal, discount_amount, tax_amount, total_amount,
          paid_amount, status, payment_status, notes, created_by_uuid, channel, customer_uuid,
          salesperson_uuid, salesperson_name)
       VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10,$11,0,'pending','unpaid',$12,$4,'store',$13,$14,$15)
       RETURNING order_uuid, order_number, order_date::text AS order_date, customer_uuid,
                 subtotal, discount_amount, tax_amount, total_amount, status, sale_type,
                 salesperson_uuid, salesperson_name`,
      [
        tenantUuid, businessUuid, number, userId || null, warehouseUuid, date, saleType,
        subtotal, discountAmount, taxAmount, total,
        data.notes ? SecurityUtils.sanitizeString(String(data.notes), { maxLength: 1000 }) : null,
        customerUuid, salesperson?.uuid || null, salesperson?.name || null,
      ],
    );
    const order = res.rows[0];

    for (const item of items) {
      // eslint-disable-next-line no-await-in-loop
      await client.query(
        `INSERT INTO sales.order_items
           (order_uuid, product_uuid, quantity, unit_price, discount_amount, subtotal, total)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [order.order_uuid, item.productId, item.quantity, item.unitPrice, item.discount, item.subtotal, item.total],
      );
    }
    if (sourceOrderUuid) {
      await client.query('UPDATE sales.orders SET source_order_uuid = $1 WHERE order_uuid = $2', [sourceOrderUuid, order.order_uuid]);
    }
    return order;
  }

  static async listQuotations(scope, { status, search, limit = 50, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = [
      'o.tenant_uuid = $1',
      'o.business_uuid = $2',
      "o.sale_type = 'quotation'",
    ];
    if (status) {
      params.push(status);
      conds.push(`o.status::text = $${params.length}`);
    }
    if (search) {
      params.push(`%${String(search).trim().toLowerCase()}%`);
      conds.push(`(LOWER(o.order_number) LIKE $${params.length} OR LOWER(COALESCE(concat_ws(' ', uc.first_name, uc.last_name), '')) LIKE $${params.length})`);
    }
    params.push(Math.min(Number(limit) || 50, 200));
    params.push(Number(offset) || 0);

    const res = await SafeQuery.execute(
      `SELECT o.order_uuid, o.order_number, o.order_date::text AS order_date,
              o.warehouse_uuid, w.name AS warehouse_name,
              o.customer_uuid,
              NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS customer_name,
              uc.phone AS customer_phone,
              o.subtotal, o.discount_amount, o.tax_amount, o.total_amount,
              o.status::text AS status, o.notes, o.created_at,
              (SELECT COUNT(*)::int FROM sales.order_items oi WHERE oi.order_uuid = o.order_uuid) AS item_count
       FROM sales.orders o
       LEFT JOIN core.user_cache uc ON uc.user_uuid = o.customer_uuid
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = o.warehouse_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY o.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return res.rows;
  }

  static async createQuotation(scope, data = {}, userId = null) {
    assertScope(scope);
    return SafeQuery.transaction((client) => SalesDocModel.writeDocumentIn(client, scope, {
      saleType: 'quotation', prefix: 'QTN', data, userId,
    }));
  }

  /** Locks the quotation and creates the sale in one transaction: it becomes a sale once, or not at all. */
  static async convertQuotation(scope, quotationUuid, data = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(quotationUuid || ''))) throw fail(400, 'অবৈধ কোটেশন UUID');

    return SafeQuery.transaction(async (client) => {
      const { quotation, items } = await SalesDocModel.openQuotationIn(client, scope, quotationUuid);
      const order = await SaleModel.createOrderIn(client, {
        tenantUuid,
        businessUuid,
        userId,
        warehouseUuid: data.warehouse_uuid || quotation.warehouse_uuid,
        items: withSerials(items, data.serials),
        discountAmount: Number(quotation.discount_amount || 0),
        taxAmount: Number(quotation.tax_amount || 0),
        paymentMethod: data.payment_method || 'cash',
        status: 'completed',
        saleType: 'pos',
        customerId: quotation.customer_uuid || data.customer_uuid || null,
        dueDate: data.due_date || null,
        salespersonUuid: data.salesperson_uuid || await stillValidSalesperson(client, scope, quotation.salesperson_uuid),
        notes: `কোটেশন ${quotation.order_number} থেকে রূপান্তর`,
        deductInventory: true,
        channel: 'store',
        sourceOrderUuid: quotationUuid,
      });
      await SalesDocModel.closeQuotationIn(client, scope, quotationUuid);
      return { quotation_uuid: quotationUuid, order };
    });
  }

  /** A quotation still open, locked, with its lines in the shape the sale and order writers take. */
  static async openQuotationIn(client, scope, quotationUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const found = await client.query(
      `SELECT order_uuid, order_number, warehouse_uuid, customer_uuid, salesperson_uuid, notes,
              discount_amount, tax_amount, status::text AS status, sale_type
       FROM sales.orders
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND order_uuid = $3 AND sale_type = 'quotation'
       FOR UPDATE`,
      [tenantUuid, businessUuid, quotationUuid],
    );
    const quotation = found.rows[0];
    if (!quotation) throw fail(404, 'কোটেশন পাওয়া যায়নি');
    if (quotation.status !== 'pending') throw fail(409, 'এই কোটেশন ইতিমধ্যে বিক্রয় বা অর্ডারে রূপান্তরিত বা বাতিল হয়েছে');

    const lines = await client.query(
      `SELECT product_uuid, quantity, unit_price, discount_amount
       FROM sales.order_items WHERE order_uuid = $1 ORDER BY id`,
      [quotationUuid],
    );
    const items = lines.rows.map((r) => ({
      productId: r.product_uuid,
      quantity: Number(r.quantity),
      unitPrice: Number(r.unit_price),
      discount: Number(r.discount_amount || 0),
    }));
    return { quotation, items };
  }

  static async closeQuotationIn(client, scope, quotationUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    await client.query(
      `UPDATE sales.orders SET status = 'confirmed', updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND order_uuid = $3`,
      [tenantUuid, businessUuid, quotationUuid],
    );
  }

  static async getDeliveryChallan(scope, orderUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(orderUuid || ''))) throw fail(400, 'অবৈধ অর্ডার UUID');

    const [bizRes, ordRes, itemRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT business_name, business_name_en, address, phone
         FROM business.businesses WHERE tenant_uuid = $1 AND business_uuid = $2 LIMIT 1`,
        [tenantUuid, businessUuid],
      ),
      SafeQuery.execute(
        `SELECT o.order_uuid, o.order_number, o.order_date::text AS order_date,
                o.warehouse_uuid, o.notes,
                w.name AS warehouse_name,
                NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS customer_name,
                uc.phone AS customer_phone,
                NULL::text AS customer_address
         FROM sales.orders o
         LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = o.warehouse_uuid
         LEFT JOIN core.user_cache uc ON uc.user_uuid = o.customer_uuid
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $2 AND o.order_uuid = $3 LIMIT 1`,
        [tenantUuid, businessUuid, orderUuid],
      ),
      SafeQuery.execute(
        `SELECT oi.product_uuid, oi.quantity, oi.notes, p.name AS product_name, p.sku
         FROM sales.order_items oi
         LEFT JOIN catalog.products p ON p.product_uuid = oi.product_uuid
         WHERE oi.order_uuid = $1 ORDER BY oi.id`,
        [orderUuid],
      ),
    ]);

    const order = ordRes.rows[0];
    if (!order) throw fail(404, 'বিক্রয় অর্ডার পাওয়া যায়নি');

    return buildChallanDocument({
      business: bizRes.rows[0] || {},
      order,
      items: itemRes.rows,
      warehouse: { warehouse_uuid: order.warehouse_uuid, name: order.warehouse_name },
    });
  }

  static async listProformas(scope, { limit = 50, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT o.order_uuid, o.order_number, o.order_date::text AS order_date,
              o.customer_uuid,
              NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS customer_name,
              uc.phone AS customer_phone,
              o.salesperson_uuid, o.salesperson_name,
              o.subtotal, o.discount_amount, o.tax_amount, o.total_amount,
              o.status::text AS status, o.notes, o.created_at,
              (SELECT COUNT(*)::int FROM sales.order_items oi WHERE oi.order_uuid = o.order_uuid) AS item_count
       FROM sales.orders o
       LEFT JOIN core.user_cache uc ON uc.user_uuid = o.customer_uuid
       WHERE o.tenant_uuid = $1 AND o.business_uuid = $2 AND o.sale_type = 'proforma'
       ORDER BY o.created_at DESC
       LIMIT $3 OFFSET $4`,
      [tenantUuid, businessUuid, Math.min(Number(limit) || 50, 200), Number(offset) || 0],
    );
    return res.rows;
  }

  static async createProforma(scope, data = {}, userId = null) {
    assertScope(scope);
    return SafeQuery.transaction((client) => SalesDocModel.writeDocumentIn(client, scope, {
      saleType: 'proforma', prefix: 'PRO', data, userId,
    }));
  }

  static async listDeliveries(scope, orderUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(orderUuid || ''))) throw fail(400, 'অবৈধ অর্ডার আইডি');

    const ordRes = await SafeQuery.execute(
      `SELECT order_uuid, order_number, order_date::text AS order_date
       FROM sales.orders WHERE tenant_uuid = $1 AND business_uuid = $2 AND order_uuid = $3 LIMIT 1`,
      [tenantUuid, businessUuid, orderUuid],
    );
    if (!ordRes.rows[0]) throw fail(404, 'বিক্রয় অর্ডার পাওয়া যায়নি');

    const [itemsRes, challansRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT oi.product_uuid, p.name AS product_name, SUM(oi.quantity) AS ordered_quantity,
                COALESCE((
                  SELECT SUM(dci.quantity)
                  FROM sales.delivery_challan_items dci
                  JOIN sales.delivery_challans dc ON dc.challan_uuid = dci.challan_uuid
                  WHERE dc.order_uuid = $1 AND dci.product_uuid = oi.product_uuid
                ), 0) AS delivered_quantity
         FROM sales.order_items oi
         LEFT JOIN catalog.products p ON p.product_uuid = oi.product_uuid
         WHERE oi.order_uuid = $1
         GROUP BY oi.product_uuid, p.name
         ORDER BY MIN(oi.id)`,
        [orderUuid],
      ),
      SafeQuery.execute(
        `SELECT dc.challan_uuid, dc.challan_number, dc.delivery_date::text AS delivery_date,
                dc.driver_name, dc.vehicle_number, dc.delivery_address, dc.notes, dc.created_at,
                COALESCE(json_agg(json_build_object(
                  'product_uuid', dci.product_uuid,
                  'product_name', dci.product_name,
                  'quantity', dci.quantity
                )) FILTER (WHERE dci.item_uuid IS NOT NULL), '[]'::json) AS items
         FROM sales.delivery_challans dc
         LEFT JOIN sales.delivery_challan_items dci ON dci.challan_uuid = dc.challan_uuid
         WHERE dc.tenant_uuid = $1 AND dc.business_uuid = $2 AND dc.order_uuid = $3
         GROUP BY dc.challan_uuid
         ORDER BY dc.created_at DESC`,
        [tenantUuid, businessUuid, orderUuid],
      ),
    ]);

    return {
      order: ordRes.rows[0],
      items: itemsRes.rows.map((r) => ({
        ...r,
        ordered_quantity: Number(r.ordered_quantity || 0),
        delivered_quantity: Number(r.delivered_quantity || 0),
        remaining_quantity: Math.max(0, Number(r.ordered_quantity || 0) - Number(r.delivered_quantity || 0)),
      })),
      challans: challansRes.rows,
    };
  }

  static async createPartialDelivery(scope, orderUuid, data = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(orderUuid || ''))) throw fail(400, 'অবৈধ অর্ডার আইডি');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ordRes = await client.query(
        `SELECT order_uuid, order_number, sale_type, status::text AS status FROM sales.orders
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND order_uuid = $3 FOR UPDATE`,
        [tenantUuid, businessUuid, orderUuid],
      );
      const order = ordRes.rows[0];
      if (!order) throw fail(404, 'বিক্রয় অর্ডার পাওয়া যায়নি');
      // A sales order delivers through its own endpoint, which also makes the sale.
      if (!isSaleType(order.sale_type)) throw fail(400, 'শুধু বিক্রয়ের চালান এখান থেকে করা যায়');
      if (order.status === 'cancelled') throw fail(400, 'বাতিল বিক্রয়ে চালান করা যাবে না');

      const orderedRes = await client.query(
        `SELECT oi.product_uuid, COALESCE(p.name, 'পণ্য') AS product_name, oi.quantity
         FROM sales.order_items oi
         LEFT JOIN catalog.products p ON p.product_uuid = oi.product_uuid
         WHERE oi.order_uuid = $1`,
        [orderUuid],
      );
      const prevRes = await client.query(
        `SELECT dci.product_uuid, COALESCE(SUM(dci.quantity), 0) AS qty
         FROM sales.delivery_challan_items dci
         JOIN sales.delivery_challans dc ON dc.challan_uuid = dci.challan_uuid
         WHERE dc.order_uuid = $1
         GROUP BY dci.product_uuid`,
        [orderUuid],
      );
      const alreadyDelivered = {};
      prevRes.rows.forEach((r) => { alreadyDelivered[String(r.product_uuid)] = Number(r.qty || 0); });

      const planned = planPartialDelivery({
        orderedItems: orderedRes.rows,
        alreadyDelivered,
        requestedItems: data.items,
      });

      const month = todayInDhaka().slice(0, 7).replace('-', '');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sales.delivery_challans:${tenantUuid}:${businessUuid}`]);
      const cntRes = await client.query(
        `SELECT COUNT(*) AS cnt FROM sales.delivery_challans WHERE tenant_uuid = $1 AND business_uuid = $2`,
        [tenantUuid, businessUuid],
      );
      const challanNumber = `CHN-${month}-${String(Number(cntRes.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;
      const deliveryDate = String(data.delivery_date || todayInDhaka()).slice(0, 10);

      const dcRes = await client.query(
        `INSERT INTO sales.delivery_challans
           (tenant_uuid, business_uuid, order_uuid, challan_number, delivery_date,
            driver_name, vehicle_number, delivery_address, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10)
         RETURNING challan_uuid, challan_number, delivery_date::text AS delivery_date,
                   driver_name, vehicle_number, delivery_address, notes, created_at`,
        [
          tenantUuid, businessUuid, orderUuid, challanNumber, deliveryDate,
          data.driver_name ? String(data.driver_name).trim().slice(0, 150) : null,
          data.vehicle_number ? String(data.vehicle_number).trim().slice(0, 80) : null,
          data.delivery_address ? String(data.delivery_address).trim().slice(0, 500) : null,
          data.notes ? String(data.notes).trim().slice(0, 1000) : null,
          userId || null,
        ],
      );
      const challan = dcRes.rows[0];

      for (const item of planned) {
        await client.query(
          `INSERT INTO sales.delivery_challan_items (challan_uuid, product_uuid, product_name, quantity)
           VALUES ($1,$2,$3,$4)`,
          [challan.challan_uuid, item.product_uuid, item.product_name, item.quantity],
        );
      }

      await client.query('COMMIT');
      return { ...challan, items: planned };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}

module.exports = SalesDocModel;

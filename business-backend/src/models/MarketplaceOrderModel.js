const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const StockLedger = require('../inventory/stockLedger');
const marketplaceRules = require('../marketplace/marketplaceRules');
const orderRules = require('../marketplace/marketplaceOrderRules');

function fail(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function hashKey(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

class MarketplaceOrderModel {
  static async placeCheckoutOrder(buyerUserUuid, body = {}) {
    if (!SecurityUtils.isValidUUID(String(buyerUserUuid || ''))) {
      throw fail(401, 'অর্ডার করতে লগইন করুন');
    }
    const plan = orderRules.planCheckoutInput(body);
    const productIds = plan.items.map((i) => i.product_uuid);

    return SafeQuery.transaction(async (client) => {
      const prodRes = await client.query(
        `SELECT p.product_uuid, p.tenant_uuid, p.business_uuid, p.name, p.selling_price, p.online_price,
                p.is_marketplace_enabled, p.marketplace_status, p.is_active, p.attributes,
                b.business_name, b.is_marketplace_enabled AS biz_mp_enabled,
                COALESCE((SELECT SUM(s.quantity) FROM inventory.stock s WHERE s.product_uuid = p.product_uuid AND s.business_uuid = p.business_uuid), 0) AS live_stock,
                (SELECT w.warehouse_uuid FROM inventory.warehouses w
                 WHERE w.tenant_uuid = p.tenant_uuid AND w.business_uuid = p.business_uuid AND w.is_active = true
                 ORDER BY w.is_primary DESC, w.created_at ASC LIMIT 1) AS warehouse_uuid
         FROM catalog.products p
         JOIN business.businesses b ON b.business_uuid = p.business_uuid
         WHERE p.product_uuid = ANY($1::uuid[])`,
        [productIds],
      );

      const byId = new Map((prodRes.rows || []).map((r) => [r.product_uuid, r]));
      const pricedItems = [];

      for (const line of plan.items) {
        const prod = byId.get(line.product_uuid);
        if (!prod || !prod.is_active || !prod.is_marketplace_enabled || !prod.biz_mp_enabled || prod.marketplace_status !== 'approved') {
          throw fail(400, `পণ্যটি এখন মার্কেটপ্লেসে উপলব্ধ নয়${prod ? `: ${prod.name}` : ''}`);
        }
        const attrs = prod.attributes && typeof prod.attributes === 'object' ? prod.attributes : {};
        const onlineStock = marketplaceRules.computeOnlineStock(prod.live_stock, attrs.marketplace);
        if (onlineStock < line.quantity) {
          throw fail(409, `"${prod.name}"-এর পর্যাপ্ত অনলাইন স্টক নেই (উপলব্ধ: ${onlineStock})`);
        }
        const unitPrice = prod.online_price != null ? Number(prod.online_price) : Number(prod.selling_price);
        pricedItems.push({
          product_uuid: prod.product_uuid,
          product_name: prod.name,
          tenant_uuid: prod.tenant_uuid,
          business_uuid: prod.business_uuid,
          business_name: prod.business_name,
          warehouse_uuid: prod.warehouse_uuid,
          unit_price: unitPrice,
          quantity: line.quantity,
        });
      }

      const sellerGroups = orderRules.splitCartBySeller(pricedItems);
      const orderDate = orderRules.todayInDhaka();
      const ym = orderDate.slice(0, 7).replace('-', '');
      const createdOrders = [];

      for (const group of sellerGroups) {
        const lockKey = hashKey(`gb_order_${group.tenant_uuid}`);
        await client.query('SELECT pg_advisory_xact_lock($1)', [lockKey]);
        const countRes = await client.query(
          `SELECT COUNT(*) AS cnt FROM sales.orders WHERE tenant_uuid = $1 AND order_number LIKE $2`,
          [group.tenant_uuid, `GB-${ym}-%`],
        );
        const seq = parseInt(countRes.rows[0]?.cnt ?? 0, 10) + 1;
        const orderNumber = `GB-${ym}-${String(seq).padStart(4, '0')}`;
        const notesJson = orderRules.formatBuyerOrderNotes(
          plan.shippingAddress,
          group.commissionRate,
          group.commissionAmount,
          group.vendorPayoutAmount,
        );

        const ordRes = await client.query(
          `INSERT INTO sales.orders (
             tenant_uuid, business_uuid, order_number, user_uuid, warehouse_uuid,
             order_date, sale_type, channel, subtotal, shipping_cost, total_amount,
             paid_amount, status, payment_status, payment_method, notes
           )
           VALUES ($1, $2, $3, $4, $5, $6, 'online', 'grameenbazaar', $7, $8, $9, 0, 'pending', 'unpaid', $10, $11)
           RETURNING order_uuid, order_number, order_date::text AS order_date, total_amount, status`,
          [
            group.tenant_uuid,
            group.business_uuid,
            orderNumber,
            buyerUserUuid,
            group.warehouse_uuid,
            orderDate,
            group.subtotal,
            group.shippingCost,
            group.totalAmount,
            plan.paymentMethod,
            notesJson,
          ],
        );
        const orderRow = ordRes.rows[0];

        for (const item of group.items) {
          await client.query(
            `INSERT INTO sales.order_items (
               order_uuid, product_uuid, quantity, unit_price, subtotal, total
             )
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [orderRow.order_uuid, item.product_uuid, item.quantity, item.unit_price, item.line_total, item.line_total],
          );

          if (group.warehouse_uuid) {
            await StockLedger.applyDelta(client, {
              tenantUuid: group.tenant_uuid,
              businessUuid: group.business_uuid,
              productUuid: item.product_uuid,
              warehouseUuid: group.warehouse_uuid,
              delta: -item.quantity,
              type: 'sale',
              referenceType: 'marketplace_order',
              referenceUuid: orderRow.order_uuid,
              notes: `Grameen Bazaar ${orderNumber}`,
              userId: buyerUserUuid,
            });
          }
        }

        createdOrders.push({
          order_uuid: orderRow.order_uuid,
          order_number: orderRow.order_number,
          order_date: orderRow.order_date,
          business_uuid: group.business_uuid,
          business_name: group.business_name,
          subtotal: group.subtotal,
          shipping_cost: group.shippingCost,
          total_amount: Number(orderRow.total_amount),
          status: orderRow.status,
          fulfillment_status: 'placed',
          payment_method: plan.paymentMethod,
        });
      }

      const grandTotal = createdOrders.reduce((s, o) => s + o.total_amount, 0);
      return {
        order_count: createdOrders.length,
        grand_total: Math.round(grandTotal * 100) / 100,
        orders: createdOrders,
      };
    });
  }

  static async listBuyerOrders(buyerUserUuid, options = {}) {
    const limit = Math.min(Math.max(parseInt(options.limit ?? 20, 10) || 20, 1), 100);
    const page = Math.max(parseInt(options.page ?? 1, 10) || 1, 1);
    const offset = (page - 1) * limit;

    const [rowsRes, countRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT o.order_uuid, o.order_number, o.order_date::text AS order_date,
                o.subtotal, o.shipping_cost, o.total_amount, o.status, o.payment_status,
                o.payment_method, o.notes, b.business_uuid, b.business_name,
                (SELECT COUNT(*) FROM sales.order_items oi WHERE oi.order_uuid = o.order_uuid) AS item_count
         FROM sales.orders o
         JOIN business.businesses b ON b.business_uuid = o.business_uuid
         WHERE o.user_uuid = $1 AND o.channel = 'grameenbazaar'
         ORDER BY o.created_at DESC
         LIMIT $2 OFFSET $3`,
        [buyerUserUuid, limit, offset],
      ),
      SafeQuery.execute(
        `SELECT COUNT(*) AS total FROM sales.orders WHERE user_uuid = $1 AND channel = 'grameenbazaar'`,
        [buyerUserUuid],
      ),
    ]);

    const items = (rowsRes.rows || []).map((r) => {
      const meta = orderRules.parseOrderNotes(r.notes);
      return {
        order_uuid: r.order_uuid,
        order_number: r.order_number,
        order_date: r.order_date,
        business_uuid: r.business_uuid,
        business_name: r.business_name,
        subtotal: Number(r.subtotal) || 0,
        shipping_cost: Number(r.shipping_cost) || 0,
        total_amount: Number(r.total_amount) || 0,
        status: r.status,
        payment_status: r.payment_status,
        payment_method: r.payment_method,
        fulfillment_status: meta.fulfillment_status || 'placed',
        courier_name: meta.courier_name || null,
        tracking_number: meta.tracking_number || null,
        return_status: meta.return_status || 'none',
        return_reason: meta.return_reason || null,
        return_decision_note: meta.return_decision_note || null,
        shipping_address: meta.shipping_address || null,
        item_count: parseInt(r.item_count ?? 0, 10),
      };
    });

    return {
      items,
      total: parseInt(countRes.rows[0]?.total ?? 0, 10),
      page,
      limit,
    };
  }

  static async getBuyerOrder(buyerUserUuid, orderUuid) {
    if (!SecurityUtils.isValidUUID(String(orderUuid || ''))) {
      throw fail(400, 'অবৈধ অর্ডার আইডি');
    }
    const ordRes = await SafeQuery.execute(
      `SELECT o.order_uuid, o.order_number, o.order_date::text AS order_date,
              o.subtotal, o.shipping_cost, o.total_amount, o.status, o.payment_status,
              o.payment_method, o.notes, b.business_uuid, b.business_name
       FROM sales.orders o
       JOIN business.businesses b ON b.business_uuid = o.business_uuid
       WHERE o.order_uuid = $1 AND o.user_uuid = $2 AND o.channel = 'grameenbazaar'
       LIMIT 1`,
      [orderUuid, buyerUserUuid],
    );
    const r = ordRes.rows[0];
    if (!r) throw fail(404, 'অর্ডার পাওয়া যায়নি');

    const linesRes = await SafeQuery.execute(
      `SELECT oi.product_uuid, p.name AS product_name, p.primary_image_url,
              oi.quantity, oi.unit_price, oi.total
       FROM sales.order_items oi
       JOIN catalog.products p ON p.product_uuid = oi.product_uuid
       WHERE oi.order_uuid = $1`,
      [orderUuid],
    );

    const meta = orderRules.parseOrderNotes(r.notes);
    return {
      order_uuid: r.order_uuid,
      order_number: r.order_number,
      order_date: r.order_date,
      business_uuid: r.business_uuid,
      business_name: r.business_name,
      subtotal: Number(r.subtotal) || 0,
      shipping_cost: Number(r.shipping_cost) || 0,
      total_amount: Number(r.total_amount) || 0,
      status: r.status,
      payment_status: r.payment_status,
      payment_method: r.payment_method,
      fulfillment_status: meta.fulfillment_status || 'placed',
      shipping_address: meta.shipping_address || null,
      items: linesRes.rows || [],
    };
  }

  static async listSellerOrders(tenantUuid, businessUuid, options = {}) {
    const conditions = ['o.tenant_uuid = $1', 'o.business_uuid = $2', "o.channel = 'grameenbazaar'"];
    const params = [tenantUuid, businessUuid];
    const limit = Math.min(Math.max(parseInt(options.limit ?? 20, 10) || 20, 1), 100);
    const page = Math.max(parseInt(options.page ?? 1, 10) || 1, 1);
    const offset = (page - 1) * limit;

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [rowsRes, countRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT o.order_uuid, o.order_number, o.order_date::text AS order_date,
                o.subtotal, o.shipping_cost, o.total_amount, o.status, o.payment_status,
                o.payment_method, o.notes,
                (SELECT COUNT(*) FROM sales.order_items oi WHERE oi.order_uuid = o.order_uuid) AS item_count
         FROM sales.orders o
         ${where}
         ORDER BY o.created_at DESC
         LIMIT $3 OFFSET $4`,
        [...params, limit, offset],
      ),
      SafeQuery.execute(`SELECT COUNT(*) AS total FROM sales.orders o ${where}`, params),
    ]);

    let items = (rowsRes.rows || []).map((r) => {
      const meta = orderRules.parseOrderNotes(r.notes);
      const sub = Number(r.subtotal) || 0;
      const comm = meta.commission_amount != null ? Number(meta.commission_amount) : Math.round(sub * orderRules.DEFAULT_COMMISSION_RATE * 100) / 100;
      const payout = meta.vendor_payout_amount != null ? Number(meta.vendor_payout_amount) : Math.round((sub - comm) * 100) / 100;
      return {
        order_uuid: r.order_uuid,
        order_number: r.order_number,
        order_date: r.order_date,
        subtotal: sub,
        shipping_cost: Number(r.shipping_cost) || 0,
        total_amount: Number(r.total_amount) || 0,
        status: r.status,
        payment_status: r.payment_status,
        payment_method: r.payment_method,
        fulfillment_status: meta.fulfillment_status || (r.status === 'cancelled' ? 'cancelled' : 'placed'),
        courier_name: meta.courier_name || null,
        tracking_number: meta.tracking_number || null,
        return_status: meta.return_status || 'none',
        return_reason: meta.return_reason || null,
        return_decision_note: meta.return_decision_note || null,
        shipping_address: meta.shipping_address || null,
        commission_amount: comm,
        vendor_payout_amount: payout,
        item_count: parseInt(r.item_count ?? 0, 10),
      };
    });

    if (options.status && options.status !== 'all') {
      items = items.filter((i) => i.fulfillment_status === options.status);
    }

    return {
      items,
      total: parseInt(countRes.rows[0]?.total ?? 0, 10),
      page,
      limit,
    };
  }

  static async updateSellerOrderFulfillment(tenantUuid, businessUuid, orderUuid, input = {}) {
    return SafeQuery.transaction(async (client) => {
      const ordRes = await client.query(
        `SELECT order_uuid, order_number, warehouse_uuid, status, payment_status, notes
         FROM sales.orders
         WHERE order_uuid = $1 AND tenant_uuid = $2 AND business_uuid = $3 AND channel = 'grameenbazaar'
         FOR UPDATE`,
        [orderUuid, tenantUuid, businessUuid],
      );
      const ord = ordRes.rows[0];
      if (!ord) throw fail(404, 'অর্ডার পাওয়া যায়নি');

      const meta = orderRules.parseOrderNotes(ord.notes);
      const currentFulfillment = meta.fulfillment_status || (ord.status === 'cancelled' ? 'cancelled' : 'placed');
      const plan = orderRules.planFulfillmentUpdate(currentFulfillment, input.fulfillment_status);

      const updatedMeta = {
        ...meta,
        fulfillment_status: plan.fulfillmentStatus,
        tracking_number: input.tracking_number ? String(input.tracking_number).trim() : (meta.tracking_number || null),
        courier_name: input.courier_name ? String(input.courier_name).trim() : (meta.courier_name || null),
        updated_at: new Date().toISOString(),
      };

      const updRes = await client.query(
        `UPDATE sales.orders
         SET status = $4::sales.order_status,
             payment_status = COALESCE($5::sales.payment_status, payment_status),
             notes = $6,
             updated_at = NOW()
         WHERE order_uuid = $1 AND tenant_uuid = $2 AND business_uuid = $3
         RETURNING order_uuid, order_number, status, payment_status`,
        [orderUuid, tenantUuid, businessUuid, plan.orderStatus, plan.paymentStatus, JSON.stringify(updatedMeta)],
      );

      if (plan.fulfillmentStatus === 'cancelled' && ord.warehouse_uuid) {
        const linesRes = await client.query(
          `SELECT product_uuid, quantity FROM sales.order_items WHERE order_uuid = $1`,
          [orderUuid],
        );
        for (const line of linesRes.rows || []) {
          await StockLedger.applyDelta(client, {
            tenantUuid,
            businessUuid,
            productUuid: line.product_uuid,
            warehouseUuid: ord.warehouse_uuid,
            delta: Number(line.quantity),
            type: 'sale_return',
            referenceType: 'marketplace_order_cancel',
            referenceUuid: orderUuid,
            notes: `Cancelled ${ord.order_number}`,
          });
        }
      }

      return {
        order_uuid: updRes.rows[0].order_uuid,
        order_number: updRes.rows[0].order_number,
        status: updRes.rows[0].status,
        payment_status: updRes.rows[0].payment_status,
        fulfillment_status: plan.fulfillmentStatus,
      };
    });
  }

  static async getVendorWallet(tenantUuid, businessUuid) {
    const ordRes = await SafeQuery.execute(
      `SELECT subtotal, status, notes
       FROM sales.orders
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND channel = 'grameenbazaar'`,
      [tenantUuid, businessUuid],
    );
    const summary = orderRules.summarizeVendorWallet(ordRes.rows || []);

    let payoutConfig = null;
    try {
      const kycRes = await SafeQuery.execute(
        `SELECT payout_method, payout_account, payout_schedule, verification_status
         FROM marketplace.vendor_kyc
         WHERE business_uuid = $1 LIMIT 1`,
        [businessUuid],
      );
      payoutConfig = kycRes.rows[0] || null;
    } catch (_) {
      payoutConfig = null;
    }

    return {
      ...summary,
      payout_config: payoutConfig,
    };
  }

  static async requestBuyerReturn(buyerUserUuid, orderUuid, input = {}) {
    return SafeQuery.transaction(async (client) => {
      const ordRes = await client.query(
        `SELECT order_uuid, status, notes
         FROM sales.orders
         WHERE order_uuid = $1 AND user_uuid = $2 AND channel = 'grameenbazaar'
         FOR UPDATE`,
        [orderUuid, buyerUserUuid],
      );
      const ord = ordRes.rows[0];
      if (!ord) throw fail(404, 'অর্ডার পাওয়া যায়নি');

      const meta = orderRules.parseOrderNotes(ord.notes);
      const fulfillmentStatus = meta.fulfillment_status || (ord.status === 'completed' ? 'delivered' : 'placed');
      const currentReturnStatus = meta.return_status || 'none';
      const plan = orderRules.planReturnRequest(fulfillmentStatus, currentReturnStatus, input);

      const updatedMeta = {
        ...meta,
        return_status: plan.returnStatus,
        return_reason: plan.reason,
        return_requested_at: new Date().toISOString(),
      };

      await client.query(
        `UPDATE sales.orders SET notes = $2, updated_at = NOW() WHERE order_uuid = $1`,
        [orderUuid, JSON.stringify(updatedMeta)],
      );

      return {
        order_uuid: orderUuid,
        return_status: plan.returnStatus,
        return_reason: plan.reason,
      };
    });
  }

  static async decideSellerReturn(tenantUuid, businessUuid, orderUuid, input = {}) {
    return SafeQuery.transaction(async (client) => {
      const ordRes = await client.query(
        `SELECT order_uuid, order_number, warehouse_uuid, payment_status, notes
         FROM sales.orders
         WHERE order_uuid = $1 AND tenant_uuid = $2 AND business_uuid = $3 AND channel = 'grameenbazaar'
         FOR UPDATE`,
        [orderUuid, tenantUuid, businessUuid],
      );
      const ord = ordRes.rows[0];
      if (!ord) throw fail(404, 'অর্ডার পাওয়া যায়নি');

      const meta = orderRules.parseOrderNotes(ord.notes);
      const currentReturnStatus = meta.return_status || 'none';
      const plan = orderRules.planReturnDecision(currentReturnStatus, input);

      const updatedMeta = {
        ...meta,
        return_status: plan.returnStatus,
        return_decision_note: plan.decisionNote,
        return_decided_at: new Date().toISOString(),
      };

      const updRes = await client.query(
        `UPDATE sales.orders
         SET payment_status = COALESCE($4::sales.payment_status, payment_status),
             notes = $5,
             updated_at = NOW()
         WHERE order_uuid = $1 AND tenant_uuid = $2 AND business_uuid = $3
         RETURNING order_uuid, order_number, payment_status`,
        [orderUuid, tenantUuid, businessUuid, plan.paymentStatus, JSON.stringify(updatedMeta)],
      );

      if (plan.returnStatus === 'approved' && ord.warehouse_uuid) {
        const linesRes = await client.query(
          `SELECT product_uuid, quantity FROM sales.order_items WHERE order_uuid = $1`,
          [orderUuid],
        );
        for (const line of linesRes.rows || []) {
          await StockLedger.applyDelta(client, {
            tenantUuid,
            businessUuid,
            productUuid: line.product_uuid,
            warehouseUuid: ord.warehouse_uuid,
            delta: Number(line.quantity),
            type: 'sale_return',
            referenceType: 'marketplace_order_return',
            referenceUuid: orderUuid,
            notes: `Return ${ord.order_number}`,
          });
        }
      }

      return {
        order_uuid: updRes.rows[0].order_uuid,
        order_number: updRes.rows[0].order_number,
        return_status: plan.returnStatus,
        payment_status: updRes.rows[0].payment_status,
        return_decision_note: plan.decisionNote,
      };
    });
  }

  static async getAdminSummary() {
    const [ordRes, listRes, kycRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT o.subtotal, o.status, o.notes, b.business_uuid, b.business_name
         FROM sales.orders o
         JOIN business.businesses b ON b.business_uuid = o.business_uuid
         WHERE o.channel = 'grameenbazaar'`,
      ),
      SafeQuery.execute(
        `SELECT COUNT(*) AS cnt FROM catalog.products
         WHERE is_active = true AND is_marketplace_enabled = true AND marketplace_status = 'pending_review'`,
      ),
      SafeQuery.execute(
        `SELECT COUNT(*) AS cnt FROM marketplace.vendor_kyc WHERE verification_status = 'pending_verification'`,
      ).catch(() => ({ rows: [{ cnt: 0 }] })),
    ]);

    const rows = ordRes.rows || [];
    const summary = orderRules.summarizeVendorWallet(rows);
    let openReturns = 0;
    const byVendor = new Map();

    for (const r of rows) {
      const meta = orderRules.parseOrderNotes(r.notes);
      if (meta.return_status === 'requested') openReturns += 1;
      if (!byVendor.has(r.business_uuid)) {
        byVendor.set(r.business_uuid, { business_uuid: r.business_uuid, business_name: r.business_name, rows: [] });
      }
      byVendor.get(r.business_uuid).rows.push(r);
    }

    const vendors = [...byVendor.values()].map((v) => ({
      business_uuid: v.business_uuid,
      business_name: v.business_name,
      ...orderRules.summarizeVendorWallet(v.rows),
    }));

    return {
      ...summary,
      pending_listings: parseInt(listRes.rows[0]?.cnt ?? 0, 10),
      pending_kyc: parseInt(kycRes.rows[0]?.cnt ?? 0, 10),
      open_returns: openReturns,
      vendors,
    };
  }

  static async listDisputes() {
    const res = await SafeQuery.execute(
      `SELECT o.order_uuid, o.order_number, o.order_date::text AS order_date,
              o.total_amount, o.payment_status, o.notes, b.business_uuid, b.business_name
       FROM sales.orders o
       JOIN business.businesses b ON b.business_uuid = o.business_uuid
       WHERE o.channel = 'grameenbazaar'
       ORDER BY o.updated_at DESC NULLS LAST
       LIMIT 100`,
    );
    const items = (res.rows || [])
      .map((r) => {
        const meta = orderRules.parseOrderNotes(r.notes);
        return {
          order_uuid: r.order_uuid,
          order_number: r.order_number,
          order_date: r.order_date,
          business_uuid: r.business_uuid,
          business_name: r.business_name,
          total_amount: Number(r.total_amount) || 0,
          payment_status: r.payment_status,
          return_status: meta.return_status || 'none',
          return_reason: meta.return_reason || null,
        };
      })
      .filter((i) => i.return_status === 'requested' || i.return_status === 'rejected');

    return { items, total: items.length };
  }
}

module.exports = MarketplaceOrderModel;

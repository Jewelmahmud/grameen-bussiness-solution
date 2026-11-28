const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { planFcommerceOrder, validateFcommerceTransition } = require('../channel/fcommerceRules');

function httpErr(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class FcommerceModel {
  static async listOrders(scope, { status, channel } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['tenant_uuid = $1', 'business_uuid = $2'];
    if (status) { params.push(status); conds.push(`status = $${params.length}`); }
    if (channel) { params.push(channel); conds.push(`channel = $${params.length}`); }

    const res = await SafeQuery.execute(
      `SELECT order_uuid, order_number, channel, customer_name, customer_phone,
              delivery_address, district, items, subtotal, delivery_charge, advance_paid, cod_amount,
              courier_name, tracking_code, status, order_date::text AS order_date, notes, created_at
       FROM channel.fcommerce_orders
       WHERE ${conds.join(' AND ')}
       ORDER BY created_at DESC LIMIT 100`,
      params,
    );
    return res.rows;
  }

  static async createOrder(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planFcommerceOrder(data);

    return SafeQuery.transaction(async (client) => {
      const month = todayInDhaka().slice(0, 7).replace('-', '');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`channel.fcommerce:${tenantUuid}:${businessUuid}`]);
      const cnt = await client.query(
        `SELECT COUNT(*) AS cnt FROM channel.fcommerce_orders WHERE tenant_uuid = $1 AND business_uuid = $2`,
        [tenantUuid, businessUuid],
      );
      const orderNumber = `FC-${month}-${String(Number(cnt.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;
      const orderDate = String(data.order_date || todayInDhaka()).slice(0, 10);

      const res = await client.query(
        `INSERT INTO channel.fcommerce_orders
           (tenant_uuid, business_uuid, order_number, channel, customer_name, customer_phone,
            delivery_address, district, items, subtotal, delivery_charge, advance_paid, cod_amount,
            status, order_date, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,'new',$14::date,$15,$16)
         RETURNING order_uuid, order_number, channel, customer_name, customer_phone,
                   subtotal, delivery_charge, advance_paid, cod_amount, status, order_date::text AS order_date`,
        [
          tenantUuid, businessUuid, orderNumber, plan.channel, plan.customerName, plan.customerPhone,
          plan.deliveryAddress, plan.district, JSON.stringify(plan.items),
          plan.subtotal, plan.deliveryCharge, plan.advancePaid, plan.codAmount,
          orderDate, plan.notes, userUuid || null,
        ],
      );
      return res.rows[0];
    });
  }

  static async updateStatus(scope, orderUuid, { status } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(orderUuid)) throw httpErr('অবৈধ অর্ডার UUID', 400);

    return SafeQuery.transaction(async (client) => {
      const cur = await client.query(
        `SELECT order_uuid, status FROM channel.fcommerce_orders
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND order_uuid = $3 FOR UPDATE`,
        [tenantUuid, businessUuid, orderUuid],
      );
      if (!cur.rows[0]) throw httpErr('অর্ডার পাওয়া যায়নি', 404);
      validateFcommerceTransition(cur.rows[0].status, status);

      const upd = await client.query(
        `UPDATE channel.fcommerce_orders SET status = $1, updated_at = CURRENT_TIMESTAMP
         WHERE order_uuid = $2
         RETURNING order_uuid, order_number, status, updated_at`,
        [status, orderUuid],
      );
      return upd.rows[0];
    });
  }

  static async assignCourier(scope, orderUuid, { courierName, trackingCode } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(orderUuid)) throw httpErr('অবৈধ অর্ডার UUID', 400);
    const courier = String(courierName || '').trim();
    if (!courier) throw httpErr('কুরিয়ারের নাম দিন', 400);

    const res = await SafeQuery.execute(
      `UPDATE channel.fcommerce_orders
       SET courier_name = $1, tracking_code = $2,
           status = CASE WHEN status IN ('new', 'confirmed', 'packed') THEN 'shipped' ELSE status END,
           updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $3 AND business_uuid = $4 AND order_uuid = $5
       RETURNING order_uuid, order_number, courier_name, tracking_code, status`,
      [courier.slice(0, 50), trackingCode ? String(trackingCode).trim().slice(0, 100) : null, tenantUuid, businessUuid, orderUuid],
    );
    if (!res.rows[0]) throw httpErr('অর্ডার পাওয়া যায়নি', 404);
    return res.rows[0];
  }
}

module.exports = FcommerceModel;

const pool = require('../config/database');
const SecurityUtils = require('../utils/security');
const https = require('https');

const SafeQuery = {
  async execute(text, params) { return pool.query(text, params); },
  async transaction(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch (_) {}
      throw err;
    } finally { client.release(); }
  },
};

function notFound(msg) { const e = new Error(msg); e.statusCode = 404; return e; }
function badRequest(msg) { const e = new Error(msg); e.statusCode = 400; return e; }

// ─── HTTP helper (no external dependencies) ──────────────────────────────────

function httpPost(url, headers, body) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const urlObj = new URL(url);
    const options = {
      hostname: urlObj.hostname,
      port: urlObj.port || 443,
      path: urlObj.pathname + urlObj.search,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload), ...headers },
    };
    const req = https.request(options, (r) => {
      let data = '';
      r.on('data', (chunk) => { data += chunk; });
      r.on('end', () => {
        try { resolve({ status: r.statusCode, body: JSON.parse(data) }); }
        catch (_) { resolve({ status: r.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => { req.destroy(); reject(new Error('Courier API timeout')); });
    req.write(payload);
    req.end();
  });
}

function httpGet(url, headers) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const options = {
      hostname: urlObj.hostname,
      port: urlObj.port || 443,
      path: urlObj.pathname + urlObj.search,
      method: 'GET',
      headers: { 'Content-Type': 'application/json', ...headers },
    };
    const req = https.request(options, (r) => {
      let data = '';
      r.on('data', (chunk) => { data += chunk; });
      r.on('end', () => {
        try { resolve({ status: r.statusCode, body: JSON.parse(data) }); }
        catch (_) { resolve({ status: r.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => { req.destroy(); reject(new Error('Courier API timeout')); });
    req.end();
  });
}

// ─── Courier integrations ─────────────────────────────────────────────────────

class SteadfastAPI {
  static BASE = 'https://portal.steadfast.com.bd/api/v1';

  static async createParcel(credentials, parcel) {
    const res = await httpPost(
      `${this.BASE}/create_order`,
      { 'Api-Key': credentials.api_key, 'Secret-Key': credentials.secret_key },
      {
        invoice: parcel.invoice,
        recipient_name: parcel.recipient_name,
        recipient_phone: parcel.recipient_phone,
        recipient_address: parcel.recipient_address,
        cod_amount: parcel.cod_amount || 0,
        note: parcel.note || '',
      },
    );
    if (res.status !== 200 && res.status !== 201) {
      throw badRequest(`Steadfast error: ${JSON.stringify(res.body)}`);
    }
    return res.body;
  }

  static async trackParcel(credentials, consignmentId) {
    const res = await httpGet(
      `${this.BASE}/status_by_cid/${consignmentId}`,
      { 'Api-Key': credentials.api_key, 'Secret-Key': credentials.secret_key },
    );
    return res.body;
  }
}

class PathaoAPI {
  static BASE = 'https://merchant.pathao.com/api/v1';

  static async createParcel(credentials, parcel) {
    const res = await httpPost(
      `${this.BASE}/orders`,
      { Authorization: `Bearer ${credentials.access_token}` },
      {
        store_id: credentials.store_id,
        merchant_order_id: parcel.invoice,
        recipient_name: parcel.recipient_name,
        recipient_phone: parcel.recipient_phone,
        recipient_address: parcel.recipient_address,
        recipient_city: parcel.recipient_city || 1,
        recipient_zone: parcel.recipient_zone || 1,
        delivery_type: parcel.delivery_type || 48,
        item_type: parcel.item_type || 2,
        special_instruction: parcel.note || '',
        item_quantity: parcel.item_quantity || 1,
        item_weight: parcel.item_weight || 0.5,
        amount_to_collect: parcel.cod_amount || 0,
        item_description: parcel.item_description || '',
      },
    );
    if (res.status !== 200 && res.status !== 201) {
      throw badRequest(`Pathao error: ${JSON.stringify(res.body)}`);
    }
    return res.body;
  }

  static async trackParcel(credentials, consignmentId) {
    const res = await httpGet(
      `${this.BASE}/orders/${consignmentId}/info`,
      { Authorization: `Bearer ${credentials.access_token}` },
    );
    return res.body;
  }
}

// ─── LogisticsModel ───────────────────────────────────────────────────────────

class LogisticsModel {

  static async _getCourierConfig(tenantUuid, courier, client = pool) {
    const res = await client.query(
      `SELECT config_json FROM logistics.courier_configs
        WHERE tenant_uuid = $1 AND courier = $2 AND is_active = true
        LIMIT 1`,
      [tenantUuid, courier],
    );
    if (!res.rows[0]) throw badRequest(`${courier} কুরিয়ার কনফিগার করা নেই — Settings থেকে API key দিন`);
    try { return JSON.parse(res.rows[0].config_json); }
    catch (_) { throw badRequest(`${courier} কনফিগারেশন অবৈধ`); }
  }

  // ── Courier configs ──────────────────────────────────────────────────────

  static async listCourierConfigs(tenantUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const res = await SafeQuery.execute(
      `SELECT courier, is_active, created_at, updated_at
         FROM logistics.courier_configs
        WHERE tenant_uuid = $1
        ORDER BY courier`,
      [tenantUuid],
    );
    return res.rows;
  }

  static async saveCourierConfig(tenantUuid, courier, configData) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const allowedCouriers = ['steadfast', 'pathao', 'grameen_delivery'];
    if (!allowedCouriers.includes(courier)) throw badRequest(`অবৈধ কুরিয়ার: ${courier}`);
    const configJson = JSON.stringify(configData);
    const res = await SafeQuery.execute(
      `INSERT INTO logistics.courier_configs (tenant_uuid, courier, config_json, is_active)
       VALUES ($1, $2, $3, true)
       ON CONFLICT (tenant_uuid, courier)
       DO UPDATE SET config_json = $3, is_active = true, updated_at = CURRENT_TIMESTAMP
       RETURNING courier, is_active, created_at`,
      [tenantUuid, courier, configJson],
    );
    return res.rows[0];
  }

  // ── Delivery orders ──────────────────────────────────────────────────────

  static async listDeliveryOrders(tenantUuid, { courier, status, orderUuid, limit = 50, offset = 0 } = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const conditions = ['d.tenant_uuid = $1'];
    const params = [tenantUuid];

    if (courier) { params.push(courier); conditions.push(`d.courier = $${params.length}`); }
    if (status) { params.push(status); conditions.push(`d.status = $${params.length}`); }
    if (orderUuid && SecurityUtils.isValidUUID(orderUuid)) { params.push(orderUuid); conditions.push(`d.order_uuid = $${params.length}`); }

    params.push(Number(limit) || 50, Number(offset) || 0);
    const res = await SafeQuery.execute(
      `SELECT d.delivery_uuid, d.order_uuid, d.courier, d.tracking_number,
              d.consignment_id, d.status, d.recipient_name, d.recipient_phone,
              d.recipient_address, d.cod_amount::numeric, d.created_at, d.shipped_at
         FROM logistics.delivery_orders d
        WHERE ${conditions.join(' AND ')}
        ORDER BY d.created_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return res.rows;
  }

  static async getDeliveryOrder(tenantUuid, deliveryUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(deliveryUuid)) throw badRequest('Invalid UUID');
    const res = await SafeQuery.execute(
      `SELECT * FROM logistics.delivery_orders WHERE tenant_uuid = $1 AND delivery_uuid = $2`,
      [tenantUuid, deliveryUuid],
    );
    if (!res.rows[0]) throw notFound('ডেলিভারি অর্ডার পাওয়া যায়নি');
    return res.rows[0];
  }

  static async createDeliveryOrder(tenantUuid, data, createdByUuid = null) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const recipientName = SecurityUtils.sanitizeString(data.recipient_name, 255);
    const recipientPhone = SecurityUtils.sanitizePhone(data.recipient_phone);
    const recipientAddress = SecurityUtils.sanitizeString(data.recipient_address, 500);
    if (!recipientName || !recipientPhone || !recipientAddress) {
      throw badRequest('প্রাপকের নাম, ফোন ও ঠিকানা প্রয়োজন');
    }

    const res = await SafeQuery.execute(
      `INSERT INTO logistics.delivery_orders
         (tenant_uuid, order_uuid, courier, recipient_name, recipient_phone,
          recipient_address, cod_amount, notes, status, created_by_uuid)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9)
       RETURNING *`,
      [
        tenantUuid,
        data.order_uuid && SecurityUtils.isValidUUID(data.order_uuid) ? data.order_uuid : null,
        data.courier || 'steadfast',
        recipientName, recipientPhone, recipientAddress,
        Number(data.cod_amount) || 0,
        data.notes ? SecurityUtils.sanitizeString(data.notes, 1000) : null,
        createdByUuid,
      ],
    );
    return res.rows[0];
  }

  static async shipOrder(tenantUuid, deliveryUuid, createdByUuid = null) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(deliveryUuid)) throw badRequest('Invalid UUID');

    const orderRes = await SafeQuery.execute(
      `SELECT * FROM logistics.delivery_orders WHERE tenant_uuid = $1 AND delivery_uuid = $2`,
      [tenantUuid, deliveryUuid],
    );
    const order = orderRes.rows[0];
    if (!order) throw notFound('ডেলিভারি অর্ডার পাওয়া যায়নি');
    if (order.status !== 'pending') throw badRequest('শুধুমাত্র pending অর্ডার পাঠানো যাবে');

    const credentials = await this._getCourierConfig(tenantUuid, order.courier);
    const invoice = order.order_uuid
      ? `ORD-${order.order_uuid.slice(0, 8).toUpperCase()}`
      : `DEL-${order.delivery_uuid.slice(0, 8).toUpperCase()}`;

    let courierResponse;
    let consignmentId;
    let trackingNumber;

    if (order.courier === 'steadfast') {
      courierResponse = await SteadfastAPI.createParcel(credentials, {
        invoice,
        recipient_name: order.recipient_name,
        recipient_phone: order.recipient_phone,
        recipient_address: order.recipient_address,
        cod_amount: Number(order.cod_amount) || 0,
        note: order.notes || '',
      });
      consignmentId = courierResponse?.consignment?.consignment_id || courierResponse?.consignment_id;
      trackingNumber = consignmentId;
    } else if (order.courier === 'pathao') {
      courierResponse = await PathaoAPI.createParcel(credentials, {
        invoice,
        recipient_name: order.recipient_name,
        recipient_phone: order.recipient_phone,
        recipient_address: order.recipient_address,
        cod_amount: Number(order.cod_amount) || 0,
        note: order.notes || '',
      });
      consignmentId = courierResponse?.data?.consignment_id || courierResponse?.consignment_id;
      trackingNumber = consignmentId;
    } else {
      throw badRequest(`${order.courier} এখনো ইন্টিগ্রেশন সম্পন্ন হয়নি`);
    }

    const updRes = await SafeQuery.execute(
      `UPDATE logistics.delivery_orders
          SET status = 'shipped', consignment_id = $3, tracking_number = $4,
              courier_response_json = $5, shipped_at = CURRENT_TIMESTAMP
        WHERE tenant_uuid = $1 AND delivery_uuid = $2
        RETURNING *`,
      [tenantUuid, deliveryUuid, consignmentId, trackingNumber, JSON.stringify(courierResponse)],
    );
    return updRes.rows[0];
  }

  static async trackOrder(tenantUuid, deliveryUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(deliveryUuid)) throw badRequest('Invalid UUID');

    const orderRes = await SafeQuery.execute(
      `SELECT * FROM logistics.delivery_orders WHERE tenant_uuid = $1 AND delivery_uuid = $2`,
      [tenantUuid, deliveryUuid],
    );
    const order = orderRes.rows[0];
    if (!order) throw notFound('ডেলিভারি অর্ডার পাওয়া যায়নি');
    if (!order.consignment_id) throw badRequest('এই অর্ডার এখনো কুরিয়ারে পাঠানো হয়নি');

    const credentials = await this._getCourierConfig(tenantUuid, order.courier);
    let trackingData;

    if (order.courier === 'steadfast') {
      trackingData = await SteadfastAPI.trackParcel(credentials, order.consignment_id);
    } else if (order.courier === 'pathao') {
      trackingData = await PathaoAPI.trackParcel(credentials, order.consignment_id);
    } else {
      throw badRequest(`${order.courier} ট্র্যাকিং সমর্থিত নয়`);
    }

    // Update status from tracking
    const courierStatus = trackingData?.status || trackingData?.data?.order_status;
    if (courierStatus) {
      const localStatus = this._mapCourierStatus(order.courier, courierStatus);
      await SafeQuery.execute(
        `UPDATE logistics.delivery_orders SET status = $3, updated_at = CURRENT_TIMESTAMP
          WHERE tenant_uuid = $1 AND delivery_uuid = $2`,
        [tenantUuid, deliveryUuid, localStatus],
      );
    }

    return { delivery_uuid: deliveryUuid, consignment_id: order.consignment_id, courier: order.courier, tracking: trackingData };
  }

  static _mapCourierStatus(courier, courierStatus) {
    const steadfastMap = { 'Delivered': 'delivered', 'Partial Delivered': 'partial_delivered', 'Cancelled': 'cancelled', 'Hold': 'on_hold', 'In Review': 'in_review' };
    const pathaoMap = { 'Delivered': 'delivered', 'Delivery Failed': 'cancelled', 'Picked': 'shipped', 'Processing': 'shipped' };
    const map = courier === 'steadfast' ? steadfastMap : pathaoMap;
    return map[courierStatus] || 'shipped';
  }
}

module.exports = LogisticsModel;

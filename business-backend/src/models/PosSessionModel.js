const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { isSaleSql } = require('../sales/salesDocRules');
const {
  planOpenSession,
  planCloseSession,
  computeZReport,
} = require('../pos/posSessionRules');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

class PosSessionModel {
  static async getCurrentSession(scope, userId) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(userId || ''))) return null;
    const res = await SafeQuery.execute(
      `SELECT s.session_uuid, s.session_number, s.warehouse_uuid, w.name AS warehouse_name,
              s.user_uuid, s.device_id, s.client_type,
              s.opening_time::text AS opening_time, s.opening_balance,
              s.status, s.notes
       FROM sales.pos_sessions s
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = s.warehouse_uuid
       WHERE s.tenant_uuid = $1 AND s.business_uuid = $2 AND s.user_uuid = $3 AND s.status = 'open'
       ORDER BY s.opening_time DESC LIMIT 1`,
      [tenantUuid, businessUuid, userId],
    );
    return res.rows[0] || null;
  }

  static async listSessions(scope, { status, limit = 30, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['s.tenant_uuid = $1', 's.business_uuid = $2'];
    if (status && ['open', 'closed'].includes(status)) {
      params.push(status);
      conds.push(`s.status = $${params.length}`);
    }
    params.push(Math.min(Number(limit) || 30, 100));
    params.push(Number(offset) || 0);

    const res = await SafeQuery.execute(
      `SELECT s.session_uuid, s.session_number, s.warehouse_uuid, w.name AS warehouse_name,
              s.user_uuid, s.device_id, s.client_type,
              s.opening_time::text AS opening_time, s.closing_time::text AS closing_time,
              s.opening_balance, s.closing_balance, s.expected_balance, s.difference,
              s.total_sales, s.total_cash, s.total_card, s.total_mobile_banking,
              s.status, s.notes
       FROM sales.pos_sessions s
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = s.warehouse_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY s.opening_time DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return res.rows;
  }

  static async openSession(scope, data = {}, userId) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(userId || ''))) {
      throw fail(400, 'ক্যাশিয়ার ইউজার আইডি প্রয়োজন');
    }
    const clean = planOpenSession(data);

    return SafeQuery.transaction(async (client) => {
      const existing = await client.query(
        `SELECT session_uuid FROM sales.pos_sessions
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND user_uuid = $3 AND status = 'open'
         LIMIT 1`,
        [tenantUuid, businessUuid, userId],
      );
      if (existing.rows[0]) {
        throw fail(409, 'আপনার একটি শিফট ইতিমধ্যে চালু আছে');
      }

      let whRes;
      if (clean.warehouse_uuid) {
        whRes = await client.query(
          `SELECT warehouse_uuid, name FROM inventory.warehouses
           WHERE tenant_uuid = $1 AND business_uuid = $2 AND warehouse_uuid = $3 LIMIT 1`,
          [tenantUuid, businessUuid, clean.warehouse_uuid],
        );
      } else {
        whRes = await client.query(
          `SELECT warehouse_uuid, name FROM inventory.warehouses
           WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true
           ORDER BY is_primary DESC NULLS LAST, created_at ASC LIMIT 1`,
          [tenantUuid, businessUuid],
        );
      }
      const wh = whRes.rows[0];
      if (!wh) throw fail(400, 'শিফট খোলার জন্য আগে একটি গুদাম তৈরি করুন');

      const month = todayInDhaka().slice(0, 7).replace('-', '');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sales.pos_sessions:${tenantUuid}:${businessUuid}`]);
      const cntRes = await client.query(
        `SELECT COUNT(*) AS cnt FROM sales.pos_sessions WHERE tenant_uuid = $1 AND business_uuid = $2`,
        [tenantUuid, businessUuid],
      );
      const sessionNumber = `SHF-${month}-${String(Number(cntRes.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;

      const ins = await client.query(
        `INSERT INTO sales.pos_sessions
           (tenant_uuid, business_uuid, session_number, warehouse_uuid, user_uuid,
            device_id, client_type, opening_time, opening_balance, status, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,CURRENT_TIMESTAMP,$8,'open',$9)
         RETURNING session_uuid, session_number, warehouse_uuid, user_uuid,
                   opening_time::text AS opening_time, opening_balance, status, notes`,
        [
          tenantUuid, businessUuid, sessionNumber, wh.warehouse_uuid, userId,
          clean.device_id, clean.client_type, clean.opening_balance, clean.notes,
        ],
      );
      return { ...ins.rows[0], warehouse_name: wh.name };
    });
  }

  static async _loadSessionOrders(executor, scope, session) {
    const { tenantUuid, businessUuid } = scope;
    const [salesRes, retRes] = await Promise.all([
      executor.query(
        `SELECT total_amount, discount_amount, tax_amount, payment_method, notes
         FROM sales.orders
         WHERE tenant_uuid = $1 AND business_uuid = $2
           AND status <> 'cancelled'
           AND ${isSaleSql('')}
           AND (
             pos_session_uuid = $3
             OR (
               pos_session_uuid IS NULL
               AND channel = 'pos'
               AND user_uuid = $4
               AND created_at >= $5::timestamp
               AND created_at <= COALESCE($6::timestamp, CURRENT_TIMESTAMP)
             )
           )`,
        [tenantUuid, businessUuid, session.session_uuid, session.user_uuid, session.opening_time, session.closing_time || null],
      ),
      executor.query(
        `SELECT r.refund_amount, o.payment_method
         FROM sales.returns r
         LEFT JOIN sales.orders o ON o.order_uuid = r.order_uuid AND o.tenant_uuid = r.tenant_uuid
         WHERE r.tenant_uuid = $1 AND r.business_uuid = $2
           AND r.status = 'approved'
           AND r.created_at >= $3::timestamp
           AND r.created_at <= COALESCE($4::timestamp, CURRENT_TIMESTAMP)`,
        [tenantUuid, businessUuid, session.opening_time, session.closing_time || null],
      ),
    ]);
    return { sales: salesRes.rows, returns: retRes.rows };
  }

  static async getZReport(scope, sessionUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(sessionUuid || ''))) throw fail(400, 'অবৈধ শিফট UUID');

    const res = await SafeQuery.execute(
      `SELECT s.*, s.opening_time::text AS opening_time, s.closing_time::text AS closing_time,
              w.name AS warehouse_name
       FROM sales.pos_sessions s
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = s.warehouse_uuid
       WHERE s.tenant_uuid = $1 AND s.business_uuid = $2 AND s.session_uuid = $3
       LIMIT 1`,
      [tenantUuid, businessUuid, sessionUuid],
    );
    const session = res.rows[0];
    if (!session) throw fail(404, 'পিওএস শিফট পাওয়া যায়নি');

    const executor = { query: (sql, params) => SafeQuery.execute(sql, params) };
    const { sales, returns } = await this._loadSessionOrders(executor, { tenantUuid, businessUuid }, session);
    return computeZReport({ session, sales, returns });
  }

  static async closeSession(scope, sessionUuid, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(sessionUuid || ''))) throw fail(400, 'অবৈধ শিফট UUID');
    const clean = planCloseSession(data);

    return SafeQuery.transaction(async (client) => {
      const curRes = await client.query(
        `SELECT s.*, s.opening_time::text AS opening_time, w.name AS warehouse_name
         FROM sales.pos_sessions s
         LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = s.warehouse_uuid
         WHERE s.tenant_uuid = $1 AND s.business_uuid = $2 AND s.session_uuid = $3
         FOR UPDATE OF s`,
        [tenantUuid, businessUuid, sessionUuid],
      );
      const session = curRes.rows[0];
      if (!session) throw fail(404, 'পিওএস শিফট পাওয়া যায়নি');
      if (session.status !== 'open') throw fail(409, 'এই শিফট আগেই বন্ধ করা হয়েছে');

      const { sales, returns } = await this._loadSessionOrders(client, { tenantUuid, businessUuid }, session);
      const report = computeZReport({
        session: { ...session, closing_balance: clean.closing_balance, status: 'closed' },
        sales,
        returns,
      });

      await client.query(
        `UPDATE sales.pos_sessions
         SET closing_time = CURRENT_TIMESTAMP,
             closing_balance = $1,
             expected_balance = $2,
             difference = $3,
             total_sales = $4,
             total_cash = $5,
             total_card = $6,
             total_mobile_banking = $7,
             status = 'closed',
             notes = COALESCE($8, notes)
         WHERE tenant_uuid = $9 AND business_uuid = $10 AND session_uuid = $11`,
        [
          clean.closing_balance,
          report.expected_balance,
          report.difference,
          report.net_sales,
          report.by_method.cash,
          report.by_method.card,
          report.by_method.mobile_banking,
          clean.notes,
          tenantUuid,
          businessUuid,
          sessionUuid,
        ],
      );

      return report;
    });
  }
}

module.exports = PosSessionModel;

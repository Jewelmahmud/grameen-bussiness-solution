const SafeQuery = require('../utils/safeQuery');
const { assertScope } = require('../utils/businessScope');

const monthStart = (day) => `${String(day).slice(0, 7)}-01`;

/** The log of every text message the shops send (core.sms_messages). */
class SmsModel {
  async businessName(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT COALESCE(NULLIF(business_name, ''), business_name_en) AS name
       FROM business.businesses WHERE tenant_uuid = $1 AND business_uuid = $2`,
      [tenantUuid, businessUuid],
    );
    return res.rows[0]?.name || '';
  }

  /** Messages accepted or on their way this month, for the whole tenant (the plan limit). */
  async usedThisMonth(tenantUuid, day, client = null) {
    const sql = `SELECT COUNT(*) AS n FROM core.sms_messages
       WHERE tenant_uuid = $1 AND status IN ('pending', 'sent') AND sent_on >= $2::date`;
    const params = [tenantUuid, monthStart(day)];
    const res = client ? await client.query(sql, params) : await SafeQuery.execute(sql, params);
    return Number(res.rows[0]?.n || 0);
  }

  /** Customers of this business who already got this kind of message on that day. */
  async remindedOn(scope, day, purpose = 'due_reminder', client = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const sql = `SELECT DISTINCT recipient_uuid FROM core.sms_messages
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND sent_on = $3::date AND purpose = $4
         AND status IN ('pending', 'sent') AND recipient_uuid IS NOT NULL`;
    const params = [tenantUuid, businessUuid, day, purpose];
    const res = client ? await client.query(sql, params) : await SafeQuery.execute(sql, params);
    return new Set(res.rows.map((r) => r.recipient_uuid));
  }

  /**
   * Before anything leaves: under a tenant lock, write a pending row for each message the plan and
   * the once-a-day rule still allow, so two requests at once cannot overshoot either.
   * @param items [{ recipient_uuid, phone, message, segments }]
   */
  async reserve(scope, items, { purpose, day, limit = null, oncePerDay = false, userId = null, referenceUuid = null }) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!items.length) return { accepted: [], rejected: [] };

    return SafeQuery.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`core.sms_messages:${tenantUuid}`]);
      let used = limit === null ? 0 : await this.usedThisMonth(tenantUuid, day, client);
      const already = oncePerDay ? await this.remindedOn(scope, day, purpose, client) : new Set();

      const accepted = [];
      const rejected = [];
      for (const item of items) {
        if (already.has(item.recipient_uuid)) { rejected.push({ ...item, reason: 'already_today' }); continue; }
        if (limit !== null && used >= limit) { rejected.push({ ...item, reason: 'quota' }); continue; }
        // eslint-disable-next-line no-await-in-loop
        const res = await client.query(
          `INSERT INTO core.sms_messages
             (tenant_uuid, business_uuid, recipient_uuid, phone, message, segments, purpose, reference_uuid,
              status, provider, sent_on, created_by_uuid)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', 'mimsms', $9::date, $10)
           RETURNING sms_uuid`,
          [tenantUuid, businessUuid, item.recipient_uuid, item.phone, item.message, item.segments,
            purpose, referenceUuid, day, userId],
        );
        used += 1;
        if (oncePerDay) already.add(item.recipient_uuid);
        accepted.push({ ...item, sms_uuid: res.rows[0].sms_uuid });
      }
      return { accepted, rejected };
    });
  }

  /** What the gateway said about one pending message. */
  async finish(smsUuid, result) {
    await SafeQuery.execute(
      `UPDATE core.sms_messages
       SET status = $2, provider_trxn_id = $3, tracking_id = $4, error = $5, updated_at = CURRENT_TIMESTAMP
       WHERE sms_uuid = $1`,
      [smsUuid, result.ok ? 'sent' : 'failed', result.trxnId || null, result.trackingId || null, result.error || null],
    );
  }

  async list(scope, { limit = 100 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT m.sms_uuid, m.recipient_uuid, m.phone, m.message, m.segments, m.purpose, m.status, m.error,
              m.sent_on::text AS sent_on, m.created_at,
              NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS name
       FROM core.sms_messages m
       LEFT JOIN core.user_cache uc ON uc.user_uuid = m.recipient_uuid
       WHERE m.tenant_uuid = $1 AND m.business_uuid = $2
       ORDER BY m.id DESC
       LIMIT $3`,
      [tenantUuid, businessUuid, Math.min(Math.max(Number(limit) || 100, 1), 500)],
    );
    return res.rows;
  }
}

module.exports = new SmsModel();

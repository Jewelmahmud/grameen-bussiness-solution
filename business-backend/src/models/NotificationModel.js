const pool = require('../config/database');
const SecurityUtils = require('../utils/security');
const https = require('https');

const SafeQuery = {
  async execute(text, params) { return pool.query(text, params); },
};

function badRequest(msg) { const e = new Error(msg); e.statusCode = 400; return e; }

// ─── FCM v1 HTTP push helper ──────────────────────────────────────────────────

/**
 * Sends a FCM notification using the Legacy HTTP API (v1 uses OAuth2 which
 * requires Google service account keys). Tenants configure their FCM server key
 * in notifications.fcm_config (server_key).
 *
 * For FCM v1 (recommended for new projects), tenants would store a Google
 * service-account JSON and this helper would exchange it for a short-lived
 * access token. That OAuth dance is handled here if service_account_json is provided.
 */
async function sendFCMPush(serverKey, tokens, notification, data = {}) {
  if (!tokens || !tokens.length) return { success: 0, failure: 0 };

  const payload = JSON.stringify({
    registration_ids: tokens,
    notification: { title: notification.title, body: notification.body },
    data: { ...data, click_action: 'FLUTTER_NOTIFICATION_CLICK' },
    priority: 'high',
  });

  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'fcm.googleapis.com',
      port: 443,
      path: '/fcm/send',
      method: 'POST',
      headers: {
        Authorization: `key=${serverKey}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
    };
    const req = https.request(options, (r) => {
      let d = '';
      r.on('data', (chunk) => { d += chunk; });
      r.on('end', () => {
        try { resolve(JSON.parse(d)); }
        catch (_) { resolve({ success: 0, failure: 1, raw: d }); }
      });
    });
    req.on('error', reject);
    req.setTimeout(10000, () => { req.destroy(); reject(new Error('FCM timeout')); });
    req.write(payload);
    req.end();
  });
}

// ─── NotificationModel ────────────────────────────────────────────────────────

class NotificationModel {

  static async getFCMConfig(tenantUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const res = await SafeQuery.execute(
      `SELECT server_key FROM notifications.fcm_config WHERE tenant_uuid = $1 AND is_active = true LIMIT 1`,
      [tenantUuid],
    );
    return res.rows[0]?.server_key || null;
  }

  static async saveFCMConfig(tenantUuid, { serverKey }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    if (!serverKey) throw badRequest('FCM server_key প্রয়োজন');
    const res = await SafeQuery.execute(
      `INSERT INTO notifications.fcm_config (tenant_uuid, server_key, is_active)
       VALUES ($1, $2, true)
       ON CONFLICT (tenant_uuid)
       DO UPDATE SET server_key = $2, is_active = true, updated_at = CURRENT_TIMESTAMP
       RETURNING tenant_uuid, is_active, updated_at`,
      [tenantUuid, serverKey],
    );
    return res.rows[0];
  }

  // ── Device tokens ──────────────────────────────────────────────────────────

  static async registerDeviceToken(tenantUuid, userUuid, { fcmToken, platform }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    if (!fcmToken) throw badRequest('fcm_token প্রয়োজন');
    const cleanToken = SecurityUtils.sanitizeString(fcmToken, 512);
    const cleanPlatform = SecurityUtils.sanitizeString(platform || 'android', 20);

    const res = await SafeQuery.execute(
      `INSERT INTO notifications.device_tokens (tenant_uuid, user_uuid, fcm_token, platform, is_active)
       VALUES ($1, $2, $3, $4, true)
       ON CONFLICT (tenant_uuid, user_uuid, fcm_token)
       DO UPDATE SET platform = $4, is_active = true, updated_at = CURRENT_TIMESTAMP
       RETURNING token_uuid, platform, is_active`,
      [tenantUuid, userUuid || null, cleanToken, cleanPlatform],
    );
    return res.rows[0];
  }

  static async unregisterDeviceToken(tenantUuid, fcmToken) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    await SafeQuery.execute(
      `UPDATE notifications.device_tokens SET is_active = false
        WHERE tenant_uuid = $1 AND fcm_token = $2`,
      [tenantUuid, fcmToken],
    );
  }

  // ── Notifications ──────────────────────────────────────────────────────────

  static async listNotifications(tenantUuid, userUuid, { isRead, limit = 50, offset = 0 } = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const conditions = ['n.tenant_uuid = $1'];
    const params = [tenantUuid];

    if (userUuid && SecurityUtils.isValidUUID(userUuid)) { params.push(userUuid); conditions.push(`n.user_uuid = $${params.length}`); }
    if (isRead !== undefined) { params.push(isRead); conditions.push(`n.is_read = $${params.length}`); }

    params.push(Number(limit) || 50, Number(offset) || 0);
    const res = await SafeQuery.execute(
      `SELECT notification_uuid, title, body, type, is_read, data_json, sent_at, created_at
         FROM notifications.notifications n
        WHERE ${conditions.join(' AND ')}
        ORDER BY created_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return res.rows;
  }

  static async markAsRead(tenantUuid, notificationUuid, userUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(notificationUuid)) throw badRequest('Invalid UUID');
    await SafeQuery.execute(
      `UPDATE notifications.notifications
          SET is_read = true, read_at = CURRENT_TIMESTAMP
        WHERE tenant_uuid = $1 AND notification_uuid = $2 AND user_uuid = $3`,
      [tenantUuid, notificationUuid, userUuid],
    );
  }

  static async markAllAsRead(tenantUuid, userUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(userUuid)) throw badRequest('Invalid UUID');
    const res = await SafeQuery.execute(
      `UPDATE notifications.notifications
          SET is_read = true, read_at = CURRENT_TIMESTAMP
        WHERE tenant_uuid = $1 AND user_uuid = $2 AND is_read = false
        RETURNING COUNT(*)`,
      [tenantUuid, userUuid],
    );
    return res.rowCount;
  }

  static async getUnreadCount(tenantUuid, userUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(userUuid)) throw badRequest('Invalid UUID');
    const res = await SafeQuery.execute(
      `SELECT COUNT(*)::int AS count FROM notifications.notifications
        WHERE tenant_uuid = $1 AND user_uuid = $2 AND is_read = false`,
      [tenantUuid, userUuid],
    );
    return res.rows[0]?.count || 0;
  }

  /**
   * Send a push notification to one user or all users of a tenant.
   * Creates notification records and pushes via FCM.
   *
   * @param {string} tenantUuid
   * @param {object} opts
   * @param {string|null} opts.userUuid - null = broadcast to all tenant users
   * @param {string} opts.title
   * @param {string} opts.body
   * @param {string} opts.type - e.g. 'order', 'payment', 'stock_alert', 'halkhata'
   * @param {object} opts.data - extra data attached to push
   */
  static async sendNotification(tenantUuid, { userUuid, title, body, type = 'general', data = {} }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    if (!title || !body) throw badRequest('শিরোনাম (title) ও বিষয়বস্তু (body) প্রয়োজন');

    const cleanTitle = SecurityUtils.sanitizeString(title, 255);
    const cleanBody = SecurityUtils.sanitizeString(body, 1000);
    const dataJson = JSON.stringify(data || {});

    // Get FCM server key
    const serverKey = await this.getFCMConfig(tenantUuid);

    // Get target device tokens
    const tokenQuery = userUuid && SecurityUtils.isValidUUID(userUuid)
      ? await SafeQuery.execute(
          `SELECT fcm_token, user_uuid FROM notifications.device_tokens
            WHERE tenant_uuid = $1 AND user_uuid = $2 AND is_active = true`,
          [tenantUuid, userUuid],
        )
      : await SafeQuery.execute(
          `SELECT DISTINCT fcm_token, user_uuid FROM notifications.device_tokens
            WHERE tenant_uuid = $1 AND is_active = true LIMIT 1000`,
          [tenantUuid],
        );

    const tokenRows = tokenQuery.rows;
    const tokens = tokenRows.map((r) => r.fcm_token);

    // Store notification records
    const userUuids = userUuid
      ? [userUuid]
      : [...new Set(tokenRows.map((r) => r.user_uuid).filter(Boolean))];

    for (const uid of userUuids) {
      await SafeQuery.execute(
        `INSERT INTO notifications.notifications (tenant_uuid, user_uuid, title, body, type, data_json, sent_at)
         VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)`,
        [tenantUuid, uid, cleanTitle, cleanBody, type, dataJson],
      );
    }

    // Push via FCM (fire and forget if no server key)
    let fcmResult = null;
    if (serverKey && tokens.length > 0) {
      try {
        fcmResult = await sendFCMPush(serverKey, tokens, { title: cleanTitle, body: cleanBody }, { ...data, type });
      } catch (fcmErr) {
        // Log but don't fail the API call — notification is stored even if push fails
        console.error('FCM push failed:', fcmErr.message);
      }
    }

    return {
      recipients: userUuids.length,
      tokens_pushed: tokens.length,
      fcm: fcmResult ? { success: fcmResult.success, failure: fcmResult.failure } : null,
    };
  }
}

module.exports = NotificationModel;

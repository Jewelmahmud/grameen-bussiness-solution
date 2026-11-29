/**
 * SQL for Daraz seller connections and pending sign-ins. Uses pool.query or the transaction client, never
 * SafeQuery.execute: it rejects parameters that shop names, Daraz messages and encrypted tokens can contain.
 */
const pool = require('../config/database');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');

const first = (result) => result.rows[0] || null;

class DarazConnectionModel {
  static async createState({ stateHash, tenantUuid, businessUuid, userUuid, termsVersion, expiresAt }) {
    await pool.query(
      `INSERT INTO daraz.oauth_states (state_hash, tenant_uuid, business_uuid, user_uuid, terms_version, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [stateHash, tenantUuid, businessUuid, userUuid, termsVersion, expiresAt],
    );
  }

  /** One statement, so a state works only once even when the return page calls twice. */
  static async consumeState({ stateHash, tenantUuid, userUuid, now }) {
    return first(await pool.query(
      `UPDATE daraz.oauth_states SET used_at = $4
       WHERE state_hash = $1 AND tenant_uuid = $2 AND user_uuid = $3 AND used_at IS NULL AND expires_at > $4
       RETURNING business_uuid, terms_version, created_at`,
      [stateHash, tenantUuid, userUuid, now],
    ));
  }

  static async findByBusiness(scope, db = pool) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    return first(await db.query(
      'SELECT * FROM daraz.connections WHERE tenant_uuid = $1 AND business_uuid = $2',
      [tenantUuid, businessUuid],
    ));
  }

  /** Not scoped: for the worker, which gets the id from its own job. */
  static async findByUuid(connectionUuid) {
    return first(await pool.query(
      'SELECT * FROM daraz.connections WHERE connection_uuid = $1',
      [connectionUuid],
    ));
  }

  static async primaryWarehouse(client, scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const row = first(await client.query(
      `SELECT warehouse_uuid FROM inventory.warehouses
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true
       ORDER BY is_primary DESC, created_at ASC LIMIT 1`,
      [tenantUuid, businessUuid],
    ));
    return row ? row.warehouse_uuid : null;
  }

  /** The warehouses a connection of this business may use, the primary one first. */
  static async listWarehouses(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const result = await pool.query(
      `SELECT warehouse_uuid, name FROM inventory.warehouses
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true
       ORDER BY is_primary DESC, name`,
      [tenantUuid, businessUuid],
    );
    return result.rows;
  }

  static async warehouseBelongs(scope, warehouseUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(warehouseUuid)) return false;
    const result = await pool.query(
      `SELECT warehouse_uuid FROM inventory.warehouses
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND warehouse_uuid = $3 AND is_active = true`,
      [tenantUuid, businessUuid, warehouseUuid],
    );
    return result.rows.length > 0;
  }

  /**
   * Connects or reconnects a business; a reconnect keeps its warehouse and stock buffer. A seller account
   * used by another business fails with the pg error (23505, ux_daraz_connections_seller).
   */
  static async save(client, row) {
    return first(await client.query(
      `INSERT INTO daraz.connections
         (tenant_uuid, business_uuid, seller_id, seller_name, short_code, access_token_enc, refresh_token_enc,
          access_expires_at, refresh_expires_at, warehouse_uuid, terms_version, terms_accepted_by,
          terms_accepted_at, connected_by_uuid)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (business_uuid) DO UPDATE SET
         seller_id = EXCLUDED.seller_id,
         seller_name = EXCLUDED.seller_name,
         short_code = EXCLUDED.short_code,
         access_token_enc = EXCLUDED.access_token_enc,
         refresh_token_enc = EXCLUDED.refresh_token_enc,
         access_expires_at = EXCLUDED.access_expires_at,
         refresh_expires_at = EXCLUDED.refresh_expires_at,
         terms_version = EXCLUDED.terms_version,
         terms_accepted_by = EXCLUDED.terms_accepted_by,
         terms_accepted_at = EXCLUDED.terms_accepted_at,
         connected_by_uuid = EXCLUDED.connected_by_uuid,
         status = 'active',
         last_error = NULL,
         updated_at = now()
       RETURNING *`,
      [
        row.tenant_uuid, row.business_uuid, row.seller_id, row.seller_name, row.short_code,
        row.access_token_enc, row.refresh_token_enc, row.access_expires_at, row.refresh_expires_at,
        row.warehouse_uuid, row.terms_version, row.terms_accepted_by, row.terms_accepted_at,
        row.connected_by_uuid,
      ],
    ));
  }

  /** Null when the row is gone or another worker holds it. */
  static async lockForRefresh(client, connectionUuid) {
    return first(await client.query(
      'SELECT * FROM daraz.connections WHERE connection_uuid = $1 FOR UPDATE SKIP LOCKED',
      [connectionUuid],
    ));
  }

  static async saveTokens(client, connectionUuid, tokens) {
    await client.query(
      `UPDATE daraz.connections SET access_token_enc = $2, refresh_token_enc = $3, access_expires_at = $4,
         refresh_expires_at = $5, status = 'active', last_error = NULL, updated_at = now()
       WHERE connection_uuid = $1`,
      [connectionUuid, tokens.accessTokenEnc, tokens.refreshTokenEnc, tokens.accessExpiresAt, tokens.refreshExpiresAt],
    );
  }

  static async recordRefreshError(client, connectionUuid, message, status) {
    await client.query(
      `UPDATE daraz.connections SET last_error = $2, status = $3, updated_at = now()
       WHERE connection_uuid = $1`,
      [connectionUuid, message, status],
    );
  }

  static async listDueForRefresh(before) {
    const result = await pool.query(
      `SELECT connection_uuid, business_uuid FROM daraz.connections
       WHERE status = 'active' AND access_expires_at <= $1
       ORDER BY access_expires_at`,
      [before],
    );
    return result.rows;
  }

  static async updateSettings(scope, { warehouseUuid, stockBuffer }) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    return first(await pool.query(
      `UPDATE daraz.connections SET warehouse_uuid = $3, stock_buffer = $4, updated_at = now()
       WHERE tenant_uuid = $1 AND business_uuid = $2
       RETURNING *`,
      [tenantUuid, businessUuid, warehouseUuid, stockBuffer],
    ));
  }

  /** Disconnects a business. Call inside a transaction; answers the removed connection, or null. */
  static async remove(client, scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const key = [tenantUuid, businessUuid];
    // The connection goes first: its row lock waits for a refresh that is still running.
    const removed = first(await client.query(
      'DELETE FROM daraz.connections WHERE tenant_uuid = $1 AND business_uuid = $2 RETURNING *',
      key,
    ));
    await client.query(
      'DELETE FROM daraz.oauth_states WHERE tenant_uuid = $1 AND business_uuid = $2',
      key,
    );
    // Jobs carry no tenant, so it is checked through the business.
    await client.query(
      `DELETE FROM daraz.jobs WHERE business_uuid = $2 AND EXISTS (
         SELECT 1 FROM business.businesses WHERE tenant_uuid = $1 AND business_uuid = $2)`,
      key,
    );
    return removed;
  }
}

module.exports = DarazConnectionModel;

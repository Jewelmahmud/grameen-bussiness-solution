const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { parseSyncCursor, normalizeDeltaLimit } = require('../pos/posSyncRules');

const num = (v) => Number(v || 0);

class PosSyncModel {
  static async pullDelta(scope, { since = null, limit = 200, includeCustomers = true } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const cursorIn = parseSyncCursor(since);
    const maxRows = normalizeDeltaLimit(limit, 200, 500);

    const timeRes = await SafeQuery.execute(`SELECT CURRENT_TIMESTAMP::text AS server_time`);
    const serverTime = timeRes.rows[0]?.server_time || new Date().toISOString();

    const prodParams = [tenantUuid, businessUuid];
    let prodHaving = '';
    if (cursorIn) {
      prodParams.push(cursorIn);
      prodHaving = `HAVING GREATEST(p.updated_at, COALESCE(MAX(s.updated_at), p.updated_at)) > $${prodParams.length}::timestamp`;
    }
    prodParams.push(maxRows + 1);

    const prodRes = await SafeQuery.execute(
      `SELECT
         p.product_uuid, p.name, p.sku, p.barcode,
         p.selling_price, p.cost_price, p.tax_percentage,
         p.track_inventory, p.is_active,
         p.has_warranty, p.warranty_period, p.requires_serial,
         p.batch_number, p.expiry_date::text AS expiry_date,
         COALESCE(SUM(s.available_quantity), 0)::numeric AS stock_quantity,
         GREATEST(p.updated_at, COALESCE(MAX(s.updated_at), p.updated_at))::text AS updated_at
       FROM catalog.products p
       LEFT JOIN inventory.stock s
         ON s.product_uuid = p.product_uuid
        AND s.tenant_uuid = p.tenant_uuid
        AND s.business_uuid = p.business_uuid
        AND s.variant_uuid IS NULL
       WHERE p.tenant_uuid = $1 AND p.business_uuid = $2
       GROUP BY p.id
       ${prodHaving}
       ORDER BY GREATEST(p.updated_at, COALESCE(MAX(s.updated_at), p.updated_at)) ASC
       LIMIT $${prodParams.length}`,
      prodParams,
    );

    const hasMore = prodRes.rows.length > maxRows;
    const productRows = hasMore ? prodRes.rows.slice(0, maxRows) : prodRes.rows;
    const products = productRows.map((row) => ({
      product_uuid: row.product_uuid,
      name: row.name,
      sku: row.sku || '',
      barcode: row.barcode || '',
      selling_price: num(row.selling_price),
      cost_price: num(row.cost_price),
      tax_percentage: num(row.tax_percentage),
      track_inventory: row.track_inventory !== false,
      is_active: row.is_active !== false,
      has_warranty: Boolean(row.has_warranty),
      warranty_period: row.warranty_period !== null && row.warranty_period !== undefined ? Number(row.warranty_period) : null,
      requires_serial: Boolean(row.requires_serial),
      batch_number: row.batch_number || null,
      expiry_date: row.expiry_date || null,
      stock_quantity: num(row.stock_quantity),
      updated_at: row.updated_at,
    }));

    let customers = [];
    if (includeCustomers) {
      const custParams = [tenantUuid, businessUuid];
      let custSince = '';
      if (cursorIn) {
        custParams.push(cursorIn);
        custSince = `AND tc.updated_at > $${custParams.length}::timestamp`;
      }
      custParams.push(maxRows);

      const custRes = await SafeQuery.execute(
        `SELECT
           tc.user_uuid AS customer_uuid,
           c.customer_code,
           COALESCE(NULLIF(concat_ws(' ', uc.first_name, uc.last_name), ''), uc.phone, c.customer_code) AS name,
           uc.phone,
           tc.credit_limit,
           COALESCE(c.is_active, true) AS is_active,
           tc.updated_at::text AS updated_at
         FROM sales.tenant_customers tc
         LEFT JOIN sales.customers c ON c.user_uuid = tc.user_uuid
         LEFT JOIN core.user_cache uc ON uc.user_uuid = tc.user_uuid
         WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2 ${custSince}
         ORDER BY tc.updated_at ASC
         LIMIT $${custParams.length}`,
        custParams,
      );
      customers = custRes.rows.map((row) => ({
        customer_uuid: row.customer_uuid,
        customer_code: row.customer_code || '',
        name: row.name || '',
        phone: row.phone || '',
        credit_limit: num(row.credit_limit),
        is_active: row.is_active !== false,
        updated_at: row.updated_at,
      }));
    }

    return {
      server_time: serverTime,
      cursor: serverTime,
      has_more: hasMore,
      products,
      customers,
    };
  }

  static async getSyncStatus(scope, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const bizRes = await SafeQuery.execute(
      `SELECT business_uuid, business_name_en AS name,
              CURRENT_TIMESTAMP::text AS server_time
       FROM business.businesses
       WHERE tenant_uuid = $1 AND business_uuid = $2
       LIMIT 1`,
      [tenantUuid, businessUuid],
    );
    const prodRes = await SafeQuery.execute(
      `SELECT COUNT(*)::int AS product_count
       FROM catalog.products
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true`,
      [tenantUuid, businessUuid],
    );
    const custRes = await SafeQuery.execute(
      `SELECT COUNT(*)::int AS customer_count
       FROM sales.tenant_customers tc
       LEFT JOIN sales.customers c ON c.user_uuid = tc.user_uuid
       WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2 AND COALESCE(c.is_active, true) = true`,
      [tenantUuid, businessUuid],
    );

    let activeSession = null;
    if (SecurityUtils.isValidUUID(String(userId || ''))) {
      const sesRes = await SafeQuery.execute(
        `SELECT session_uuid, session_number, warehouse_uuid, opening_time::text AS opening_time, opening_balance, status
         FROM sales.pos_sessions
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND user_uuid = $3 AND status = 'open'
         ORDER BY opening_time DESC LIMIT 1`,
        [tenantUuid, businessUuid, userId],
      );
      activeSession = sesRes.rows[0] || null;
    }

    const biz = bizRes.rows[0] || {};
    return {
      business_uuid: biz.business_uuid || businessUuid,
      name: biz.name || '',
      name_bn: biz.name_bn || '',
      server_time: biz.server_time || new Date().toISOString(),
      product_count: Number(prodRes.rows[0]?.product_count || 0),
      customer_count: Number(custRes.rows[0]?.customer_count || 0),
      active_session: activeSession,
    };
  }
}

module.exports = PosSyncModel;

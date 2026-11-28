const pool = require('../config/database');
const SecurityUtils = require('../utils/security');
const { validity, normalizePhone, normalizeImei, toDateStr, todayInDhaka } = require('../warranty/warrantyRules');
const { assertScope } = require('../utils/businessScope');

/**
 * Warranties per sold unit (warranty.warranties, written at sale time by SaleModel)
 * and their claims (warranty.claims). Every query is scoped to the caller's tenant and active business,
 * except lookup(): an IMEI is unique per tenant, so a lookup by serial / IMEI / phone / invoice finds a unit
 * sold by any business of the tenant.
 */
const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const CLAIM_TYPES = Object.freeze(['repair', 'replace', 'refund', 'inspection']);
const RESOLUTION_TYPES = Object.freeze(['repair', 'replace', 'refund']);
/** Allowed claim status moves. */
const MOVES = Object.freeze({
  pending: ['approved', 'rejected'],
  approved: ['in_progress', 'rejected'],
  in_progress: ['completed'],
  completed: [],
  rejected: [],
});

// Same calendar as the sale date (SaleModel), so "valid until" means the same day everywhere.
const todayStr = () => todayInDhaka();
const cap = (n, d = 50) => Math.min(Math.max(Number(n) || d, 1), 200);

const claimNumber = () =>
  `CLM-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0')}`;

const SELECT_WARRANTY = `
  SELECT w.warranty_uuid, w.warranty_number, w.product_uuid, p.name AS product_name,
         w.order_uuid, o.order_number, w.start_date AS sale_date, w.warranty_type, w.warranty_period,
         w.expiry_date, w.serial_number, w.imei, w.customer_name, w.customer_phone, w.status, w.created_at
  FROM warranty.warranties w
  JOIN sales.orders o ON o.order_uuid = w.order_uuid
  LEFT JOIN catalog.products p ON p.product_uuid = w.product_uuid`;

function decorate(row, today) {
  const saleDate = toDateStr(row.sale_date);
  const expiry = toDateStr(row.expiry_date);
  const { valid, daysLeft } = validity(expiry, today);
  return { ...row, sale_date: saleDate, expiry_date: expiry, valid: valid && row.status === 'active', days_left: daysLeft };
}

function assertUuid(id, what) {
  if (!SecurityUtils.isValidUUID(String(id))) throw httpError(400, `Invalid ${what} id`);
}

class WarrantyModel {
  static CLAIM_TYPES = CLAIM_TYPES;
  static RESOLUTION_TYPES = RESOLUTION_TYPES;
  static MOVES = MOVES;

  /** Find sold units by invoice number, serial, IMEI or customer phone. */
  static async lookup(scope, q, today = todayStr()) {
    const { tenantUuid } = assertScope(scope);
    const text = String(q ?? '').trim();
    const result = await pool.query(
      `${SELECT_WARRANTY}
       WHERE w.tenant_uuid = $1
         AND (o.order_number = $2 OR w.serial_number = $2 OR w.imei = $3 OR w.customer_phone = $4)
       ORDER BY w.start_date DESC, w.created_at DESC
       LIMIT 50`,
      [tenantUuid, text, normalizeImei(text), normalizePhone(text)],
    );
    return result.rows.map((r) => decorate(r, today));
  }

  static async list(scope, { status, expiringWithinDays, limit = 50, offset = 0, today = todayStr() } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const where = ['w.tenant_uuid = $1', 'w.business_uuid = $2'];
    if (status) {
      params.push(String(status));
      where.push(`w.status = $${params.length}`);
    }
    const days = Number(expiringWithinDays);
    if (Number.isInteger(days) && days > 0) {
      const until = new Date(`${today}T00:00:00Z`);
      until.setUTCDate(until.getUTCDate() + days);
      params.push(today, until.toISOString().slice(0, 10));
      where.push(`w.expiry_date BETWEEN $${params.length - 1} AND $${params.length}`);
    }
    params.push(cap(limit), Math.max(Number(offset) || 0, 0));
    const result = await pool.query(
      `${SELECT_WARRANTY}
       WHERE ${where.join(' AND ')}
       ORDER BY w.expiry_date ASC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows.map((r) => decorate(r, today));
  }

  static async _find(scope, warrantyUuid, today) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    assertUuid(warrantyUuid, 'warranty');
    const result = await pool.query(
      `${SELECT_WARRANTY} WHERE w.tenant_uuid = $1 AND w.business_uuid = $3 AND w.warranty_uuid = $2`,
      [tenantUuid, warrantyUuid, businessUuid],
    );
    if (!result.rows[0]) throw httpError(404, 'Warranty not found');
    return decorate(result.rows[0], today);
  }

  static async get(scope, warrantyUuid, today = todayStr()) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const warranty = await WarrantyModel._find(scope, warrantyUuid, today);
    const claims = await pool.query(
      `SELECT c.claim_uuid, c.claim_number, c.claim_date, c.issue_description, c.claim_type,
              c.resolution_type, c.resolution_date, c.resolution_notes, c.cost, c.status, c.created_at
       FROM warranty.claims c
       WHERE c.tenant_uuid = $1 AND c.business_uuid = $3 AND c.warranty_uuid = $2
       ORDER BY c.created_at DESC`,
      [tenantUuid, warrantyUuid, businessUuid],
    );
    return { ...warranty, claims: claims.rows };
  }

  /** Take an item in. Expired warranties need an explicit override with a note (goodwill repair). */
  static async createClaim(scope, warrantyUuid,
    { issueDescription, claimType = null, overrideExpired = false, notes = null, userId = null } = {},
    today = todayStr()) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const issue = String(issueDescription ?? '').trim();
    if (!issue) throw httpError(400, 'Describe the problem');
    if (claimType !== null && !CLAIM_TYPES.includes(claimType)) throw httpError(400, 'Unknown claim type');

    const warranty = await WarrantyModel._find(scope, warrantyUuid, today);
    let description = issue;
    if (!warranty.valid) {
      if (!overrideExpired) throw httpError(400, 'Warranty has expired');
      const note = String(notes ?? '').trim();
      if (!note) throw httpError(400, 'Say why an expired warranty is accepted');
      description = `${issue}\n[Accepted after warranty expired: ${note}]`;
    }

    const result = await pool.query(
      `INSERT INTO warranty.claims
         (tenant_uuid, claim_number, warranty_uuid, product_uuid, claim_date,
          issue_description, claim_type, status, created_by_uuid, business_uuid)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8, $9)
       RETURNING claim_uuid, claim_number, claim_date, issue_description, claim_type, status, created_at`,
      [tenantUuid, claimNumber(), warrantyUuid, warranty.product_uuid, today, description, claimType, userId, businessUuid],
    );
    return result.rows[0];
  }

  static async listClaims(scope, { status, limit = 50, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    let filter = '';
    if (status) {
      params.push(String(status));
      filter = ` AND c.status = $${params.length}`;
    }
    params.push(cap(limit), Math.max(Number(offset) || 0, 0));
    const result = await pool.query(
      `SELECT c.claim_uuid, c.claim_number, c.claim_date, c.issue_description, c.claim_type,
              c.resolution_type, c.resolution_date, c.resolution_notes, c.cost, c.status, c.created_at,
              w.warranty_uuid, w.warranty_number, w.serial_number, w.imei, w.customer_name, w.customer_phone,
              w.expiry_date, o.order_number, p.name AS product_name
       FROM warranty.claims c
       JOIN warranty.warranties w ON w.warranty_uuid = c.warranty_uuid
       JOIN sales.orders o ON o.order_uuid = w.order_uuid
       LEFT JOIN catalog.products p ON p.product_uuid = c.product_uuid
       WHERE c.tenant_uuid = $1 AND c.business_uuid = $2${filter}
       ORDER BY c.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows.map((r) => ({ ...r, claim_date: toDateStr(r.claim_date), expiry_date: toDateStr(r.expiry_date) }));
  }

  /** Move a claim along pending → approved → in_progress → completed (or → rejected). */
  static async updateClaim(scope, claimUuid,
    { status, resolutionType, resolutionNotes, cost, userId = null } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    assertUuid(claimUuid, 'claim');
    const current = await pool.query(
      'SELECT claim_uuid, status FROM warranty.claims WHERE tenant_uuid = $1 AND claim_uuid = $2 AND business_uuid = $3',
      [tenantUuid, claimUuid, businessUuid],
    );
    const claim = current.rows[0];
    if (!claim) throw httpError(404, 'Claim not found');
    if (!(MOVES[claim.status] || []).includes(status)) {
      throw httpError(400, `Cannot move claim from ${claim.status} to ${status}`);
    }
    if (resolutionType !== undefined && resolutionType !== null && !RESOLUTION_TYPES.includes(resolutionType)) {
      throw httpError(400, 'Unknown resolution type');
    }
    if (status === 'completed' && !resolutionType) throw httpError(400, 'Resolution type needed to complete a claim');
    let costValue = null;
    if (cost !== undefined && cost !== null && cost !== '') {
      costValue = Number(cost);
      if (!Number.isFinite(costValue) || costValue < 0) throw httpError(400, 'Cost must be zero or more');
    }

    const params = [tenantUuid, claimUuid, status, businessUuid];
    const sets = ['status = $3', 'updated_at = CURRENT_TIMESTAMP'];
    const add = (column, value) => { params.push(value); sets.push(`${column} = $${params.length}`); };
    if (resolutionType) add('resolution_type', resolutionType);
    if (costValue !== null) add('cost', costValue);
    if (resolutionNotes !== undefined && resolutionNotes !== null) add('resolution_notes', String(resolutionNotes));
    if (status === 'approved') add('approved_by_uuid', userId);
    if (status === 'in_progress' || status === 'completed') add('handled_by_uuid', userId);
    if (status === 'completed' || status === 'rejected') sets.push('resolution_date = CURRENT_DATE');
    params.push(claim.status);

    const result = await pool.query(
      `UPDATE warranty.claims SET ${sets.join(', ')}
       WHERE tenant_uuid = $1 AND claim_uuid = $2 AND business_uuid = $4 AND status = $${params.length}
       RETURNING claim_uuid, claim_number, status, resolution_type, resolution_date, resolution_notes, cost, updated_at`,
      params,
    );
    if (!result.rows[0]) throw httpError(409, 'Claim was changed by someone else, reload and try again');
    return result.rows[0];
  }
}

module.exports = WarrantyModel;

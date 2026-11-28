const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');

const DEFAULT_SETTINGS = Object.freeze({
  currency_code: 'BDT',
  currency_symbol: '৳',
  timezone: 'Asia/Dhaka',
  date_format: 'DD/MM/YYYY',
  financial_year_start: '01-07',
  enable_vat: true,
  vat_percentage: 15.0,
  enable_discount: true,
  enable_barcode: true,
  enable_warranty: true,
  low_stock_threshold: 10,
  receipt_header: null,
  receipt_footer: null,
});

const ALLOWED_CURRENCIES = new Set(['BDT', 'USD', 'EUR', 'GBP', 'INR']);
const ALLOWED_DATE_FORMATS = new Set(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']);
const FY_RE = /^(0[1-9]|[12]\d|3[01])-(0[1-9]|1[0-2])$/;

const badSettingsError = (message) => Object.assign(new Error(message), { statusCode: 400 });

/**
 * TenantSettings Model - core.tenant_settings resource access
 */
class TenantSettingsModel {
  static DEFAULT_SETTINGS = DEFAULT_SETTINGS;

  /**
   * Validate and sanitize a partial settings payload.
   * Throws statusCode 400 with a readable Bangla message on invalid values.
   */
  static validateSettings(settings = {}) {
    if (!settings || typeof settings !== 'object') {
      throw badSettingsError('অবৈধ সেটিংস তথ্য');
    }
    const clean = {};

    if (settings.currency_code !== undefined) {
      const code = String(settings.currency_code || '').trim().toUpperCase();
      if (!ALLOWED_CURRENCIES.has(code)) throw badSettingsError('অবৈধ মুদ্রা কোড (currency_code)');
      clean.currency_code = code;
    }
    if (settings.currency_symbol !== undefined) {
      const sym = SecurityUtils.sanitizeString(String(settings.currency_symbol || ''), { maxLength: 10 });
      if (!sym) throw badSettingsError('মুদ্রা প্রতীক প্রয়োজন (currency_symbol)');
      clean.currency_symbol = sym;
    }
    if (settings.timezone !== undefined) {
      const tz = SecurityUtils.sanitizeString(String(settings.timezone || ''), { maxLength: 64 });
      if (!tz) throw badSettingsError('সময় অঞ্চল প্রয়োজন (timezone)');
      clean.timezone = tz;
    }
    if (settings.date_format !== undefined) {
      const fmt = String(settings.date_format || '').trim();
      if (!ALLOWED_DATE_FORMATS.has(fmt)) throw badSettingsError('অবৈধ তারিখ ফরম্যাট (date_format)');
      clean.date_format = fmt;
    }
    if (settings.financial_year_start !== undefined) {
      const fy = String(settings.financial_year_start || '').trim();
      if (!FY_RE.test(fy)) throw badSettingsError('আর্থিক বছর শুরুর তারিখ DD-MM ফরম্যাটে দিন (যেমন: 01-07)');
      clean.financial_year_start = fy;
    }
    if (settings.vat_percentage !== undefined) {
      const vat = Number(settings.vat_percentage);
      if (!Number.isFinite(vat) || vat < 0 || vat > 100) {
        throw badSettingsError('VAT শতাংশ ০ থেকে ১০০ এর মধ্যে হতে হবে');
      }
      clean.vat_percentage = Math.round(vat * 100) / 100;
    }
    if (settings.low_stock_threshold !== undefined) {
      const th = Number(settings.low_stock_threshold);
      if (!Number.isFinite(th) || th < 0 || !Number.isInteger(th)) {
        throw badSettingsError('নিম্ন স্টক সীমা শূন্য বা পূর্ণ সংখ্যা হতে হবে');
      }
      clean.low_stock_threshold = th;
    }
    if (settings.enable_vat !== undefined) clean.enable_vat = Boolean(settings.enable_vat);
    if (settings.enable_discount !== undefined) clean.enable_discount = Boolean(settings.enable_discount);
    if (settings.enable_barcode !== undefined) clean.enable_barcode = Boolean(settings.enable_barcode);
    if (settings.enable_warranty !== undefined) clean.enable_warranty = Boolean(settings.enable_warranty);
    if (settings.receipt_header !== undefined) {
      clean.receipt_header = settings.receipt_header
        ? SecurityUtils.sanitizeString(String(settings.receipt_header), { maxLength: 1000 })
        : null;
    }
    if (settings.receipt_footer !== undefined) {
      clean.receipt_footer = settings.receipt_footer
        ? SecurityUtils.sanitizeString(String(settings.receipt_footer), { maxLength: 500 })
        : null;
    }
    return clean;
  }

  /**
   * Get tenant settings by tenant UUID
   * @param {string} tenantUuid
   * @returns {Promise<Object|null>}
   */
  static async getByTenantUuid(tenantUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }

    const query = `
      SELECT
        tenant_uuid,
        user_uuid,
        currency_code,
        currency_symbol,
        timezone,
        date_format,
        financial_year_start,
        enable_vat,
        vat_percentage,
        enable_discount,
        enable_barcode,
        enable_warranty,
        low_stock_threshold,
        receipt_header,
        receipt_footer,
        created_at,
        updated_at
      FROM core.tenant_settings
      WHERE tenant_uuid = $1
      LIMIT 1
    `;

    const result = await SafeQuery.execute(query, [tenantUuid]);
    return result.rows[0] || null;
  }

  /**
   * Upsert tenant settings for a tenant (merges partial fields over existing row or DEFAULT_SETTINGS).
   * @param {string} tenantUuid
   * @param {Object} settings
   * @returns {Promise<Object>} persisted settings row
   */
  static async upsertForTenant(tenantUuid, settings = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }

    const validated = this.validateSettings(settings);
    const existing = (await this.getByTenantUuid(tenantUuid)) || {};
    let userUuid = settings.user_uuid || existing.user_uuid || null;
    if (!userUuid) {
      const ownerRes = await SafeQuery.execute(
        `SELECT user_id FROM core.tenants WHERE tenant_uuid = $1 LIMIT 1`,
        [tenantUuid],
      );
      userUuid = ownerRes.rows[0]?.user_id || tenantUuid;
    }

    const merged = {
      ...DEFAULT_SETTINGS,
      ...existing,
      ...validated,
    };

    const query = `
      INSERT INTO core.tenant_settings (
        tenant_uuid,
        user_uuid,
        currency_code,
        currency_symbol,
        timezone,
        date_format,
        financial_year_start,
        enable_vat,
        vat_percentage,
        enable_discount,
        enable_barcode,
        enable_warranty,
        low_stock_threshold,
        receipt_header,
        receipt_footer
      ) VALUES (
        $1,
        $2,
        $3::core.currency_code,
        $4,
        $5,
        $6,
        $7,
        $8,
        $9,
        $10,
        $11,
        $12,
        $13,
        $14,
        $15
      )
      ON CONFLICT (tenant_uuid) DO UPDATE SET
        currency_code = EXCLUDED.currency_code,
        currency_symbol = EXCLUDED.currency_symbol,
        timezone = EXCLUDED.timezone,
        date_format = EXCLUDED.date_format,
        financial_year_start = EXCLUDED.financial_year_start,
        enable_vat = EXCLUDED.enable_vat,
        vat_percentage = EXCLUDED.vat_percentage,
        enable_discount = EXCLUDED.enable_discount,
        enable_barcode = EXCLUDED.enable_barcode,
        enable_warranty = EXCLUDED.enable_warranty,
        low_stock_threshold = EXCLUDED.low_stock_threshold,
        receipt_header = EXCLUDED.receipt_header,
        receipt_footer = EXCLUDED.receipt_footer,
        updated_at = CURRENT_TIMESTAMP
      RETURNING
        tenant_uuid,
        user_uuid,
        currency_code,
        currency_symbol,
        timezone,
        date_format,
        financial_year_start,
        enable_vat,
        vat_percentage,
        enable_discount,
        enable_barcode,
        enable_warranty,
        low_stock_threshold,
        receipt_header,
        receipt_footer,
        created_at,
        updated_at;
    `;

    const params = [
      tenantUuid,
      userUuid,
      merged.currency_code,
      merged.currency_symbol,
      merged.timezone,
      merged.date_format,
      merged.financial_year_start,
      merged.enable_vat,
      Number(merged.vat_percentage),
      merged.enable_discount,
      merged.enable_barcode,
      merged.enable_warranty,
      Number(merged.low_stock_threshold),
      merged.receipt_header || null,
      merged.receipt_footer || null,
    ];

    const result = await SafeQuery.execute(query, params);
    return result.rows[0];
  }

  /**
   * Delete tenant settings row for a tenant
   * @param {string} tenantUuid
   * @returns {Promise<boolean>} true if a row was deleted
   */
  static async deleteForTenant(tenantUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      throw new Error('Invalid tenant UUID format');
    }

    const query = `
      DELETE FROM core.tenant_settings
      WHERE tenant_uuid = $1
    `;

    const result = await SafeQuery.execute(query, [tenantUuid]);
    return result.rowCount > 0;
  }

  /**
   * Resolve tenant_uuid for a given user UUID (tenant where user is owner).
   * @param {string} userUuid
   * @returns {Promise<string|null>}
   */
  static async getTenantUuidForUser(userUuid) {
    if (!SecurityUtils.isValidUUID(userUuid)) {
      throw new Error('Invalid user UUID format');
    }

    const query = `
      SELECT tenant_uuid
      FROM core.tenants
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 1
    `;

    const result = await SafeQuery.execute(query, [userUuid]);
    return result.rows[0]?.tenant_uuid || null;
  }
}

module.exports = TenantSettingsModel;


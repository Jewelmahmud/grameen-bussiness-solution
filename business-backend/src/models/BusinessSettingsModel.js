/**
 * Per business settings (core.business_settings), holidays (hr.holidays) and which branch each
 * warehouse belongs to (an invoice of a non-main branch carries its code).
 */
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { planSettings, planHoliday } = require('../settings/businessSettingsRules');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const isId = (v) => SecurityUtils.isValidUUID(String(v || ''));
const COLUMNS = ['number_prefix', 'invoice_header', 'invoice_footer', 'invoice_terms', 'weekly_off_days'];
const DEFAULTS = Object.freeze({
  number_prefix: null, invoice_header: null, invoice_footer: null, invoice_terms: null, weekly_off_days: [],
});

class BusinessSettingsModel {
  async readSettings(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT ${COLUMNS.join(', ')} FROM core.business_settings WHERE tenant_uuid = $1 AND business_uuid = $2`,
      [tenantUuid, businessUuid],
    );
    return { ...DEFAULTS, ...(res.rows[0] || {}) };
  }

  /** Settings with the business's holidays, branches and warehouses. */
  async get(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const key = [tenantUuid, businessUuid];
    const [settings, holidays, branches, warehouses] = await Promise.all([
      this.readSettings(scope),
      SafeQuery.execute(
        `SELECT holiday_uuid, holiday_date::text AS holiday_date, name FROM hr.holidays
         WHERE tenant_uuid = $1 AND business_uuid = $2 ORDER BY holiday_date DESC LIMIT 200`,
        key,
      ),
      SafeQuery.execute(
        `SELECT branch_uuid, name, code, is_main, is_active FROM business.branches
         WHERE tenant_uuid = $1 AND business_uuid = $2 ORDER BY is_main DESC, created_at`,
        key,
      ),
      SafeQuery.execute(
        `SELECT warehouse_uuid, name, branch_uuid FROM inventory.warehouses
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true ORDER BY is_primary DESC, name`,
        key,
      ),
    ]);
    return { settings, holidays: holidays.rows, branches: branches.rows, warehouses: warehouses.rows };
  }

  async save(scope, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const change = planSettings(body);
    const merged = { ...(await this.readSettings(scope)), ...change };
    const res = await SafeQuery.execute(
      `INSERT INTO core.business_settings
         (tenant_uuid, business_uuid, number_prefix, invoice_header, invoice_footer, invoice_terms, weekly_off_days, updated_by_uuid)
       VALUES ($1, $2, $3, $4, $5, $6, $7::smallint[], $8)
       ON CONFLICT (business_uuid) DO UPDATE
         SET number_prefix = EXCLUDED.number_prefix, invoice_header = EXCLUDED.invoice_header,
             invoice_footer = EXCLUDED.invoice_footer, invoice_terms = EXCLUDED.invoice_terms,
             weekly_off_days = EXCLUDED.weekly_off_days, updated_by_uuid = EXCLUDED.updated_by_uuid,
             updated_at = CURRENT_TIMESTAMP
       RETURNING ${COLUMNS.join(', ')}`,
      [tenantUuid, businessUuid, merged.number_prefix, merged.invoice_header, merged.invoice_footer,
        merged.invoice_terms, merged.weekly_off_days, userId],
    );
    return res.rows[0];
  }

  async addHoliday(scope, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planHoliday(body);
    try {
      const res = await SafeQuery.execute(
        `INSERT INTO hr.holidays (tenant_uuid, business_uuid, holiday_date, name, created_by_uuid)
         VALUES ($1, $2, $3::date, $4, $5)
         RETURNING holiday_uuid, holiday_date::text AS holiday_date, name`,
        [tenantUuid, businessUuid, plan.date, plan.name, userId],
      );
      return res.rows[0];
    } catch (error) {
      if (error.code === '23505') throw fail(409, 'এই তারিখে ছুটি আগেই লেখা আছে');
      throw error;
    }
  }

  async deleteHoliday(scope, holidayUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!isId(holidayUuid)) throw fail(400, 'অবৈধ ছুটি আইডি');
    const res = await SafeQuery.execute(
      'DELETE FROM hr.holidays WHERE tenant_uuid = $1 AND business_uuid = $2 AND holiday_uuid = $3',
      [tenantUuid, businessUuid, holidayUuid],
    );
    if (!res.rowCount) throw fail(404, 'ছুটিটি পাওয়া যায়নি');
    return { deleted: true };
  }

  /** `branch_uuid` empty: the warehouse belongs to no branch (numbers carry no branch code). */
  async setWarehouseBranch(scope, warehouseUuid, body = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!isId(warehouseUuid)) throw fail(400, 'অবৈধ গুদাম আইডি');
    const branchUuid = body.branch_uuid || null;
    if (branchUuid) {
      const branch = isId(branchUuid) && (await SafeQuery.execute(
        'SELECT branch_uuid FROM business.branches WHERE tenant_uuid = $1 AND business_uuid = $2 AND branch_uuid = $3',
        [tenantUuid, businessUuid, branchUuid],
      )).rows[0];
      if (!branch) throw fail(404, 'শাখা পাওয়া যায়নি');
    }
    const res = await SafeQuery.execute(
      `UPDATE inventory.warehouses SET branch_uuid = $1, updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $2 AND business_uuid = $3 AND warehouse_uuid = $4
       RETURNING warehouse_uuid, name, branch_uuid`,
      [branchUuid, tenantUuid, businessUuid, warehouseUuid],
    );
    if (!res.rows[0]) throw fail(404, 'গুদাম পাওয়া যায়নি');
    return res.rows[0];
  }
}

module.exports = new BusinessSettingsModel();

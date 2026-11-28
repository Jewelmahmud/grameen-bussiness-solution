const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const clean = (v, max) => SecurityUtils.sanitizeString(String(v ?? ''), { maxLength: max });

/**
 * Branches of one business (business.branches, migration 009). Every business has a main branch
 * (created by the migration and by a trigger for new businesses). More branches can be added,
 * renamed and switched off; the main branch can never be switched off, and a code never changes.
 */
class BranchModel {
  async list(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT branch_uuid, name, code, address, phone, is_main, is_active, created_at
       FROM business.branches
       WHERE tenant_uuid = $1 AND business_uuid = $2
       ORDER BY is_main DESC, created_at ASC`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  async create(scope, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const name = clean(data.name, 255);
    if (!name) throw fail(400, 'শাখার নাম প্রয়োজন');
    const chosen = clean(data.code, 50).toUpperCase();

    try {
      return await SafeQuery.transaction(async (client) => {
        // Codes of one business are handed out one at a time.
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`business.branches:${tenantUuid}:${businessUuid}`]);
        let code = chosen;
        if (!code) {
          const used = new Set((await client.query(
            'SELECT code FROM business.branches WHERE tenant_uuid = $1 AND business_uuid = $2',
            [tenantUuid, businessUuid],
          )).rows.map((r) => r.code));
          let n = 1;
          while (used.has(`BR-${String(n).padStart(3, '0')}`)) n += 1;
          code = `BR-${String(n).padStart(3, '0')}`;
        }
        const res = await client.query(
          `INSERT INTO business.branches (tenant_uuid, business_uuid, name, code, address, phone, is_main)
           VALUES ($1, $2, $3, $4, $5, $6, false)
           RETURNING branch_uuid, name, code, address, phone, is_main, is_active, created_at`,
          [tenantUuid, businessUuid, name, code, clean(data.address, 1000) || null, data.phone ? SecurityUtils.sanitizePhone(data.phone) : null],
        );
        return res.rows[0];
      });
    } catch (error) {
      if (error && error.code === '23505') throw fail(409, 'এই কোড আগেই আছে');
      throw error;
    }
  }

  async update(scope, branchUuid, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(branchUuid))) throw fail(400, 'অবৈধ শাখা আইডি');

    const found = await SafeQuery.execute(
      'SELECT branch_uuid, is_main FROM business.branches WHERE tenant_uuid = $1 AND branch_uuid = $2 AND business_uuid = $3',
      [tenantUuid, branchUuid, businessUuid],
    );
    const branch = found.rows[0];
    if (!branch) throw fail(404, 'শাখা পাওয়া যায়নি');

    const params = [tenantUuid, branchUuid, businessUuid];
    const sets = [];
    const add = (column, value) => { params.push(value); sets.push(`${column} = $${params.length}`); };
    if (data.name !== undefined) {
      const name = clean(data.name, 255);
      if (!name) throw fail(400, 'শাখার নাম প্রয়োজন');
      add('name', name);
    }
    if (data.address !== undefined) add('address', clean(data.address, 1000) || null);
    if (data.phone !== undefined) add('phone', data.phone ? SecurityUtils.sanitizePhone(data.phone) : null);
    if (data.is_active !== undefined) {
      const active = data.is_active === true || data.is_active === 'true';
      if (!active && branch.is_main) throw fail(400, 'প্রধান শাখা বন্ধ করা যাবে না');
      add('is_active', active);
    }
    if (!sets.length) throw fail(400, 'আপডেট করার কিছু নেই');

    const res = await SafeQuery.execute(
      `UPDATE business.branches SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $1 AND branch_uuid = $2 AND business_uuid = $3
       RETURNING branch_uuid, name, code, address, phone, is_main, is_active, updated_at`,
      params,
    );
    return res.rows[0];
  }
}

module.exports = new BranchModel();

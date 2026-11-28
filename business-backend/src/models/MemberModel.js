const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const AuditLog = require('../utils/auditLog');
const { MEMBER_ROLES } = require('../auth/permissions');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const clean = (v, max) => SecurityUtils.sanitizeString(String(v ?? ''), { maxLength: max });
const EDITABLE_STATUS = ['active', 'suspended'];

const COLUMNS = `member_uuid, tenant_uuid, user_uuid, role, business_uuid, branch_uuid, warehouse_uuid,
                 status, designation, phone, added_by_uuid, created_at, updated_at`;

/**
 * Staff of a tenant (core.tenant_members, migration 010). The owner is not a row here: the owner is
 * core.tenants.user_id. Removing ends the membership only; the GiLab account stays.
 */
class MemberModel {
  /** The person's newest active membership (they work for that tenant), or null. */
  async findActiveByUser(userUuid) {
    if (!SecurityUtils.isValidUUID(userUuid)) return null;
    const res = await SafeQuery.execute(
      `SELECT ${COLUMNS} FROM core.tenant_members
       WHERE user_uuid = $1 AND status = 'active'
       ORDER BY updated_at DESC LIMIT 1`,
      [userUuid],
    );
    return res.rows[0] || null;
  }

  async list(tenantUuid) {
    const res = await SafeQuery.execute(
      `SELECT m.member_uuid, m.user_uuid, m.role, m.business_uuid, m.branch_uuid, m.warehouse_uuid, m.status,
              m.designation, COALESCE(m.phone, uc.phone) AS phone, m.created_at,
              TRIM(CONCAT_WS(' ', uc.first_name, uc.last_name)) AS name, uc.email
       FROM core.tenant_members m
       LEFT JOIN core.user_cache uc ON uc.user_uuid = m.user_uuid
       WHERE m.tenant_uuid = $1 AND m.status <> 'removed'
       ORDER BY m.created_at ASC`,
      [tenantUuid],
    );
    return res.rows;
  }

  async countActive(tenantUuid) {
    const res = await SafeQuery.execute(
      `SELECT COUNT(*)::int AS count FROM core.tenant_members WHERE tenant_uuid = $1 AND status = 'active'`,
      [tenantUuid],
    );
    return Number(res.rows[0]?.count || 0);
  }

  async _ownBusiness(client, tenantUuid, businessUuid) {
    if (!businessUuid) return null;
    if (!SecurityUtils.isValidUUID(businessUuid)) throw fail(400, 'অবৈধ ব্যবসা আইডি');
    const res = await client.query(
      'SELECT business_uuid FROM business.businesses WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true',
      [tenantUuid, businessUuid],
    );
    if (!res.rows[0]) throw fail(400, 'ব্যবসা পাওয়া যায়নি');
    return res.rows[0].business_uuid;
  }

  /** Add a person (already a GiLab account) to the tenant's staff. Re-adding a removed member reactivates them. */
  async add(tenantUuid, data = {}, actorUuid = null) {
    const userUuid = data.user_uuid;
    if (!SecurityUtils.isValidUUID(userUuid)) throw fail(400, 'ব্যবহারকারী অবৈধ (user_uuid)');
    if (!MEMBER_ROLES.includes(data.role)) throw fail(400, 'ভূমিকা অবৈধ (manager, accountant, cashier, staff)');

    return SafeQuery.transaction(async (client) => {
      const owner = (await client.query('SELECT user_id FROM core.tenants WHERE tenant_uuid = $1', [tenantUuid])).rows[0];
      if (!owner) throw fail(404, 'টেন্যান্ট পাওয়া যায়নি');
      if (owner.user_id === userUuid) throw fail(400, 'মালিককে স্টাফ হিসেবে যোগ করা যাবে না');
      const businessUuid = await this._ownBusiness(client, tenantUuid, data.business_uuid);

      const phone = data.phone ? SecurityUtils.sanitizePhone(String(data.phone)) : null;
      await client.query(
        `INSERT INTO core.user_cache (user_uuid, email, first_name, last_name, phone)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_uuid) DO NOTHING`,
        [userUuid, data.email ? SecurityUtils.sanitizeEmail(data.email) : null, clean(data.first_name, 255) || null, clean(data.last_name, 255) || null, phone],
      );

      const res = await client.query(
        `INSERT INTO core.tenant_members
           (tenant_uuid, user_uuid, role, business_uuid, branch_uuid, warehouse_uuid, designation, phone, added_by_uuid)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (tenant_uuid, user_uuid) DO UPDATE
           SET role = EXCLUDED.role, business_uuid = EXCLUDED.business_uuid, branch_uuid = EXCLUDED.branch_uuid,
               warehouse_uuid = EXCLUDED.warehouse_uuid, designation = EXCLUDED.designation, phone = EXCLUDED.phone,
               added_by_uuid = EXCLUDED.added_by_uuid, status = 'active', updated_at = CURRENT_TIMESTAMP
           WHERE core.tenant_members.status = 'removed'
         RETURNING ${COLUMNS}`,
        [
          tenantUuid, userUuid, data.role, businessUuid,
          SecurityUtils.isValidUUID(data.branch_uuid) ? data.branch_uuid : null,
          SecurityUtils.isValidUUID(data.warehouse_uuid) ? data.warehouse_uuid : null,
          clean(data.designation, 100) || null, phone, actorUuid,
        ],
      );
      if (!res.rows[0]) throw fail(409, 'এই ব্যক্তি আগেই স্টাফ হিসেবে যুক্ত আছে');
      await AuditLog.record(client, {
        tenantUuid, businessUuid, actorUuid, action: 'staff.add', entityType: 'tenant_member', entityUuid: res.rows[0].member_uuid,
        details: { user_uuid: userUuid, role: data.role },
      });
      return res.rows[0];
    });
  }

  async _lock(client, tenantUuid, memberUuid) {
    if (!SecurityUtils.isValidUUID(memberUuid)) throw fail(400, 'অবৈধ স্টাফ আইডি');
    const row = (await client.query(
      `SELECT ${COLUMNS} FROM core.tenant_members
       WHERE tenant_uuid = $1 AND member_uuid = $2 AND status <> 'removed' FOR UPDATE`,
      [tenantUuid, memberUuid],
    )).rows[0];
    if (!row) throw fail(404, 'স্টাফ পাওয়া যায়নি');
    return row;
  }

  /** Change role, business scope, designation, or suspend/reactivate. */
  async update(tenantUuid, memberUuid, patch = {}, actorUuid = null) {
    if (patch.role !== undefined && !MEMBER_ROLES.includes(patch.role)) throw fail(400, 'ভূমিকা অবৈধ (manager, accountant, cashier, staff)');
    if (patch.status !== undefined && !EDITABLE_STATUS.includes(patch.status)) throw fail(400, 'অবস্থা অবৈধ (active বা suspended)');

    return SafeQuery.transaction(async (client) => {
      const current = await this._lock(client, tenantUuid, memberUuid);
      const next = {
        role: patch.role ?? current.role,
        status: patch.status ?? current.status,
        business: current.business_uuid,
        designation: patch.designation !== undefined ? (clean(patch.designation, 100) || null) : current.designation,
      };
      if (Object.prototype.hasOwnProperty.call(patch, 'business_uuid')) {
        next.business = await this._ownBusiness(client, tenantUuid, patch.business_uuid);
      }
      const res = await client.query(
        `UPDATE core.tenant_members
         SET role = $3, status = $4, business_uuid = $5, designation = $6, updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $1 AND member_uuid = $2
         RETURNING ${COLUMNS}`,
        [tenantUuid, memberUuid, next.role, next.status, next.business, next.designation],
      );
      await AuditLog.record(client, {
        tenantUuid, businessUuid: next.business, actorUuid, action: 'staff.update', entityType: 'tenant_member', entityUuid: memberUuid,
        details: { from: { role: current.role, status: current.status, business_uuid: current.business_uuid }, to: { role: next.role, status: next.status, business_uuid: next.business } },
      });
      return res.rows[0];
    });
  }

  /** End the membership (row kept, status removed). The GiLab account is untouched. */
  async remove(tenantUuid, memberUuid, actorUuid = null) {
    return SafeQuery.transaction(async (client) => {
      const current = await this._lock(client, tenantUuid, memberUuid);
      const res = await client.query(
        `UPDATE core.tenant_members SET status = 'removed', updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $1 AND member_uuid = $2
         RETURNING ${COLUMNS}`,
        [tenantUuid, memberUuid],
      );
      await AuditLog.record(client, {
        tenantUuid, businessUuid: current.business_uuid, actorUuid, action: 'staff.remove', entityType: 'tenant_member', entityUuid: memberUuid,
        details: { role: current.role, user_uuid: current.user_uuid },
      });
      return res.rows[0];
    });
  }
}

module.exports = new MemberModel();

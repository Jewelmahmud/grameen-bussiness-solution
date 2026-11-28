const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');

class AuditLogModel {
  static async record(executor, scope, { actorUuid = null, action, entityType = null, entityUuid = null, details = {} } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const runner = executor && typeof executor.query === 'function'
      ? executor
      : { query: (sql, params) => SafeQuery.execute(sql, params) };

    const cleanAction = SecurityUtils.sanitizeString(String(action || 'event'), { maxLength: 100 });
    const cleanType = entityType ? SecurityUtils.sanitizeString(String(entityType), { maxLength: 80 }) : null;
    const cleanEntity = entityUuid && SecurityUtils.isValidUUID(String(entityUuid)) ? entityUuid : null;

    const res = await runner.query(
      `INSERT INTO core.audit_log
         (tenant_uuid, business_uuid, actor_uuid, action, entity_type, entity_uuid, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
       RETURNING audit_uuid, tenant_uuid, business_uuid, actor_uuid, action, entity_type, entity_uuid, details, created_at`,
      [tenantUuid, businessUuid, actorUuid || null, cleanAction, cleanType, cleanEntity, JSON.stringify(details || {})],
    );
    return res.rows[0];
  }

  static async list(scope, { action, entityType, limit = 50, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = [
      'a.tenant_uuid = $1',
      '(a.business_uuid = $2 OR a.business_uuid IS NULL)',
    ];
    if (action) {
      params.push(String(action));
      conds.push(`a.action = $${params.length}`);
    }
    if (entityType) {
      params.push(String(entityType));
      conds.push(`a.entity_type = $${params.length}`);
    }
    params.push(Math.min(Number(limit) || 50, 200));
    params.push(Number(offset) || 0);

    const res = await SafeQuery.execute(
      `SELECT a.audit_uuid, a.business_uuid, a.actor_uuid, a.action,
              a.entity_type, a.entity_uuid, a.details,
              a.created_at::date::text AS log_date, a.created_at,
              COALESCE(NULLIF(TRIM(COALESCE(uc.first_name, '') || ' ' || COALESCE(uc.last_name, '')), ''), '') AS actor_name
       FROM core.audit_log a
       LEFT JOIN core.user_cache uc ON uc.user_uuid = a.actor_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY a.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return res.rows;
  }
}

module.exports = AuditLogModel;

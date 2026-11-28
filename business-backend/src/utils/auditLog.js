/** Audit log v1 (core.audit_log, migration 010): written inside the transaction of the change it records. */
async function record(client, {
  tenantUuid, businessUuid = null, actorUuid = null, action, entityType = null, entityUuid = null, details = null,
}) {
  await client.query(
    `INSERT INTO core.audit_log (tenant_uuid, business_uuid, actor_uuid, action, entity_type, entity_uuid, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [tenantUuid, businessUuid, actorUuid, action, entityType, entityUuid, details ? JSON.stringify(details) : null],
  );
}

module.exports = { record };

/**
 * Who can be named as the salesperson of a sale or sales document: the business's active staff
 * members (local roles) and its active HR employees. The name saved is always the database's.
 */
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');

const PEOPLE = `SELECT m.user_uuid AS uuid,
         COALESCE(NULLIF(concat_ws(' ', uc.first_name, uc.last_name), ''), m.phone, m.designation, 'কর্মী') AS name,
         'staff' AS kind
  FROM core.tenant_members m
  LEFT JOIN core.user_cache uc ON uc.user_uuid = m.user_uuid
  WHERE m.tenant_uuid = $1 AND m.status = 'active' AND (m.business_uuid IS NULL OR m.business_uuid = $2)
  UNION ALL
  SELECT e.employee_uuid AS uuid, e.name, 'employee' AS kind
  FROM hr.employees e
  WHERE e.tenant_uuid = $1 AND e.business_uuid = $2 AND e.status = 'active'`;

async function listSalespeople(scope) {
  const { tenantUuid, businessUuid } = assertScope(scope);
  const res = await SafeQuery.execute(
    `SELECT s.uuid, s.name, s.kind FROM (${PEOPLE}) s ORDER BY s.name LIMIT 500`,
    [tenantUuid, businessUuid],
  );
  return res.rows;
}

/** Runs on the caller's transaction client. Nothing chosen: null. Someone unknown: 400. */
async function resolveSalesperson(client, scope, uuid) {
  if (uuid === null || uuid === undefined || uuid === '') return null;
  const { tenantUuid, businessUuid } = assertScope(scope);
  const unknown = Object.assign(new Error('বিক্রয়কর্মী পাওয়া যায়নি (salesperson)'), { statusCode: 400 });
  if (!SecurityUtils.isValidUUID(String(uuid))) throw unknown;
  const res = await client.query(
    `SELECT s.uuid, s.name FROM (${PEOPLE}) s WHERE s.uuid = $3 LIMIT 1`,
    [tenantUuid, businessUuid, uuid],
  );
  const person = res.rows[0];
  if (!person) throw unknown;
  return { uuid: person.uuid, name: String(person.name).slice(0, 150) };
}

/**
 * The salesperson saved on an earlier document, for a sale or order made from it: their id while they
 * are still with the business, else null (the document must not become unusable when someone leaves).
 */
async function stillValidSalesperson(client, scope, uuid) {
  try {
    return (await resolveSalesperson(client, scope, uuid))?.uuid || null;
  } catch (error) {
    if (error.statusCode === 400) return null;
    throw error;
  }
}

module.exports = { listSalespeople, resolveSalesperson, stillValidSalesperson };

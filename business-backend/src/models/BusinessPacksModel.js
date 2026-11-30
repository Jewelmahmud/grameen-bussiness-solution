/**
 * business.business_packs (migration 040): packs switched on or off for one business, on top of
 * the packs of its type. `db` is a pool or a transaction client, anything with query().
 */
const { PACK_MODULES } = require('../plans/packs');
const { MODULE_ID_TO_CODE } = require('../modules/moduleCodes');

const INSERT = `INSERT INTO business.business_packs
  (tenant_uuid, business_uuid, pack_id, is_enabled, source, updated_by_uuid)
  VALUES ($1, $2, $3, $4, $5, $6)`;

const values = ({
  tenantUuid, businessUuid, packId, isEnabled, source, userId = null,
}) => [tenantUuid, businessUuid, packId, Boolean(isEnabled), source, userId];

class BusinessPacksModel {
  /** Every row of one business: [{ packId, isEnabled, source }]. */
  static async rows(db, businessUuid) {
    const result = await db.query(
      `SELECT pack_id, is_enabled, source FROM business.business_packs
        WHERE business_uuid = $1 ORDER BY pack_id`,
      [businessUuid],
    );
    return result.rows.map((r) => ({ packId: r.pack_id, isEnabled: r.is_enabled, source: r.source }));
  }

  /** Writes a choice, replacing an earlier one. */
  static async save(db, args) {
    await db.query(
      `${INSERT}
       ON CONFLICT (business_uuid, pack_id) DO UPDATE SET is_enabled = EXCLUDED.is_enabled,
         source = EXCLUDED.source, updated_by_uuid = EXCLUDED.updated_by_uuid, updated_at = now()`,
      values(args),
    );
  }

  /** Switches on the tenant modules these packs need; most packs need none. */
  static async enableModules(db, tenantUuid, packIds) {
    const codes = [...new Set((packIds || []).flatMap((id) => PACK_MODULES[id] || []))]
      .map((id) => MODULE_ID_TO_CODE[id])
      .filter(Boolean);
    if (!codes.length) return;
    await db.query(
      `INSERT INTO core.tenant_modules (tenant_uuid, module_uuid, is_enabled, activated_at)
       SELECT $1, m.module_uuid, true, CURRENT_TIMESTAMP
         FROM core.modules m WHERE m.code = ANY($2::text[]) AND m.is_active = true
       ON CONFLICT (tenant_uuid, module_uuid) DO UPDATE SET is_enabled = true,
         activated_at = COALESCE(core.tenant_modules.activated_at, CURRENT_TIMESTAMP),
         deactivated_at = NULL, updated_at = CURRENT_TIMESTAMP`,
      [tenantUuid, codes],
    );
  }
}

module.exports = BusinessPacksModel;

const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/**
 * Which industry a business is in and which capability packs follow from it (ADR-011, ADR-013).
 * Old business types reach their sub-industry through core.legacy_business_type_map, new taxonomy
 * types directly; a type nobody mapped falls back to general_universal_erp.
 * A business may also have packs of its own (business.business_packs), added to those of its type.
 */
class BusinessIndustryModel {
  /**
   * The business a request works on (the requested one, else the tenant's primary active one).
   * Returns { businessUuid, subIndustryId, packIds } (packIds null when the taxonomy
   * tables are not seeded), or null when the tenant has no active business.
   * A requested business that is not this tenant's active business is a 403, a malformed id a 400.
   */
  static async forRequest(tenantUuid, requestedBusinessUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw new Error('Invalid tenant UUID format');
    const requested = requestedBusinessUuid || null;
    if (requested && !SecurityUtils.isValidUUID(requested)) throw fail(400, 'অবৈধ ব্যবসা আইডি');

    const result = await SafeQuery.execute(
      `SELECT b.business_uuid, si.id AS sub_industry_id, si.default_packs,
              (SELECT array_agg(tp.pack_id ORDER BY tp.pack_id)
                 FROM core.business_type_packs tp
                WHERE tp.business_type_uuid = COALESCE(nt.business_type_uuid, lm.business_type_uuid)) AS extra_packs,
              (SELECT array_agg(bp.pack_id ORDER BY bp.pack_id)
                 FROM business.business_packs bp
                WHERE bp.business_uuid = b.business_uuid AND bp.is_enabled) AS business_packs
       FROM business.businesses b
       LEFT JOIN core.business_types nt ON nt.business_type_uuid = b.business_type_uuid
       LEFT JOIN core.legacy_business_type_map lm ON lm.legacy_business_type_uuid = b.business_type_uuid
       LEFT JOIN core.sub_industries si
         ON si.id = COALESCE(nt.sub_industry_id, lm.sub_industry_id, 'general_universal_erp')
       WHERE b.tenant_uuid = $1 AND b.is_active = true
         AND ($2::uuid IS NULL OR b.business_uuid = $2::uuid)
       ORDER BY b.is_primary DESC, b.created_at ASC
       LIMIT 1`,
      [tenantUuid, requested],
    );
    const row = result.rows[0];
    if (!row) {
      if (requested) throw fail(403, 'এই ব্যবসায় আপনার প্রবেশাধিকার নেই');
      return null;
    }
    const packIds = row.sub_industry_id
      ? [...new Set([...(row.default_packs || []), ...(row.extra_packs || []), ...(row.business_packs || [])])]
      : null;
    return {
      businessUuid: row.business_uuid,
      subIndustryId: row.sub_industry_id || null,
      packIds,
    };
  }

  /**
   * Sub-industry and packs a business type leads to (an old business.business_types id through the
   * legacy map, or a new core.business_types id), for use inside the transaction that creates the
   * business. `db` is any object with query(). Null when the taxonomy tables hold nothing for it.
   */
  static async packsOfType(db, businessTypeUuid) {
    const result = await db.query(
      `SELECT si.id AS sub_industry_id, si.default_packs,
              (SELECT array_agg(tp.pack_id ORDER BY tp.pack_id)
                 FROM core.business_type_packs tp
                WHERE tp.business_type_uuid = COALESCE(nt.business_type_uuid, lm.business_type_uuid)) AS extra_packs
       FROM (SELECT $1::uuid AS type_uuid) t
       LEFT JOIN core.business_types nt ON nt.business_type_uuid = t.type_uuid
       LEFT JOIN core.legacy_business_type_map lm ON lm.legacy_business_type_uuid = t.type_uuid
       JOIN core.sub_industries si ON si.id = COALESCE(nt.sub_industry_id, lm.sub_industry_id)`,
      [businessTypeUuid],
    );
    const row = result.rows[0];
    if (!row || !row.sub_industry_id) return null;
    return {
      subIndustryId: row.sub_industry_id,
      packIds: [...new Set([...(row.default_packs || []), ...(row.extra_packs || [])])],
    };
  }
}

module.exports = BusinessIndustryModel;

/**
 * "More features": the optional packs of one business, and switching them on or off.
 */
const pool = require('../config/database');
const PlanModel = require('./PlanModel');
const BusinessPacksModel = require('./BusinessPacksModel');
const { entitlementsFromPlan } = require('../plans/entitlements');
const { OPTIONAL_PACKS, PACK_FEATURES } = require('../plans/packs');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** The packs the type of the business starts with (not its own extra packs). */
async function typePacksOf({ tenantUuid, businessUuid }) {
  const result = await pool.query(
    `SELECT si.default_packs,
            (SELECT array_agg(tp.pack_id ORDER BY tp.pack_id)
               FROM core.business_type_packs tp
              WHERE tp.business_type_uuid = COALESCE(nt.business_type_uuid, lm.business_type_uuid)) AS extra_packs
       FROM business.businesses b
       LEFT JOIN core.business_types nt ON nt.business_type_uuid = b.business_type_uuid
       LEFT JOIN core.legacy_business_type_map lm ON lm.legacy_business_type_uuid = b.business_type_uuid
       LEFT JOIN core.sub_industries si
         ON si.id = COALESCE(nt.sub_industry_id, lm.sub_industry_id, 'general_universal_erp')
      WHERE b.tenant_uuid = $1 AND b.business_uuid = $2 AND b.is_active = true`,
    [tenantUuid, businessUuid],
  );
  const row = result.rows[0];
  if (!row) throw fail(403, 'এই ব্যবসায় আপনার প্রবেশাধিকার নেই');
  return new Set([...(row.default_packs || []), ...(row.extra_packs || [])]);
}

class BusinessFeatureModel {
  /** @returns {Promise<{packs: object[]}>} */
  static async get(scope) {
    const typePacks = await typePacksOf(scope);
    const own = new Map((await BusinessPacksModel.rows(pool, scope.businessUuid)).map((r) => [r.packId, r.isEnabled]));
    // the size tier alone: what the plan would allow whatever the business type is
    const planFeatures = new Set(entitlementsFromPlan(await PlanModel.getForTenant(scope.tenantUuid)).features);
    return {
      packs: OPTIONAL_PACKS.map((id) => {
        const included = typePacks.has(id);
        return {
          id,
          features: [...PACK_FEATURES[id]],
          enabled: included || own.get(id) === true,
          included,
          canChange: !included,
          inPlan: PACK_FEATURES[id].every((f) => planFeatures.has(f)),
        };
      }),
    };
  }

  /** Saves the owner's choice for one optional pack and returns the new list. */
  static async setPack(scope, packId, enabled, userId) {
    if (typeof enabled !== 'boolean') throw fail(400, 'চালু বা বন্ধ নির্বাচন করুন');
    if (!OPTIONAL_PACKS.includes(packId)) throw fail(400, 'এই সুবিধাটি আলাদাভাবে চালু বা বন্ধ করা যায় না');
    const typePacks = await typePacksOf(scope);
    if (typePacks.has(packId)) throw fail(400, 'এই সুবিধাটি আপনার ব্যবসার ধরনে অন্তর্ভুক্ত');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await BusinessPacksModel.save(client, {
        tenantUuid: scope.tenantUuid, businessUuid: scope.businessUuid, packId, isEnabled: enabled, source: 'owner', userId,
      });
      // Switching off leaves the module rows: other businesses of the tenant may use them.
      if (enabled) await BusinessPacksModel.enableModules(client, scope.tenantUuid, [packId]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return BusinessFeatureModel.get(scope);
  }
}

module.exports = BusinessFeatureModel;

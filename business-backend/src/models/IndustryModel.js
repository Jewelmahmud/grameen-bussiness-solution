const fs = require('fs');
const path = require('path');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');

const BN_FILE = path.join(__dirname, '..', '..', 'schemas', 'data', 'taxonomy-bn.json');
let cachedBn = null;
function loadBn() {
  if (cachedBn) return cachedBn;
  try {
    cachedBn = JSON.parse(fs.readFileSync(BN_FILE, 'utf8'));
  } catch {
    cachedBn = { groups: {}, subIndustries: {}, businessTypes: {} };
  }
  return cachedBn;
}

/**
 * Public industry taxonomy catalog for Phase 4 sign-up, plan preview, and setup.
 * Hides `future` sub-industries (and any group left with zero visible sub-industries).
 */
class IndustryModel {
  static async getCatalog() {
    const bn = loadBn();
    const [groupsRes, subsRes, typesRes, packsRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT id, code, name, status, sort_order
           FROM core.industry_groups
          WHERE status = 'active'
          ORDER BY sort_order ASC, id ASC`,
      ),
      SafeQuery.execute(
        `SELECT id, group_id, name, status, default_packs, sort_order
           FROM core.sub_industries
          WHERE status <> 'future'
          ORDER BY sort_order ASC, id ASC`,
      ),
      SafeQuery.execute(
        `SELECT bt.business_type_uuid, bt.code, bt.name, bt.name_bn, bt.sub_industry_id,
                COALESCE(
                  (SELECT array_agg(tp.pack_id ORDER BY tp.pack_id)
                     FROM core.business_type_packs tp
                    WHERE tp.business_type_uuid = bt.business_type_uuid),
                  '{}'::text[]
                ) AS extra_packs
           FROM core.business_types bt
          WHERE bt.is_active = true
          ORDER BY bt.name ASC`,
      ),
      SafeQuery.execute(
        `SELECT id, name, build_status, build_state, feature_keys
           FROM core.capability_packs
          ORDER BY id ASC`,
      ),
    ]);

    const typesBySub = new Map();
    (typesRes.rows || []).forEach((row) => {
      const list = typesBySub.get(row.sub_industry_id) || [];
      list.push({
        businessTypeUuid: row.business_type_uuid,
        code: row.code,
        name: row.name,
        nameBn: row.name_bn || bn.businessTypes?.[row.code] || null,
        extraPacks: Array.isArray(row.extra_packs) ? row.extra_packs : [],
      });
      typesBySub.set(row.sub_industry_id, list);
    });

    const subsByGroup = new Map();
    (subsRes.rows || []).forEach((row) => {
      const list = subsByGroup.get(row.group_id) || [];
      list.push({
        id: row.id,
        name: row.name,
        nameBn: bn.subIndustries?.[row.id] || null,
        status: row.status,
        defaultPacks: Array.isArray(row.default_packs) ? row.default_packs : [],
        businessTypes: typesBySub.get(row.id) || [],
      });
      subsByGroup.set(row.group_id, list);
    });

    const groups = (groupsRes.rows || [])
      .map((g) => ({
        id: g.id,
        code: g.code,
        name: g.name,
        nameBn: bn.groups?.[g.id] || null,
        subIndustries: subsByGroup.get(g.id) || [],
      }))
      .filter((g) => g.subIndustries.length > 0);

    const packs = {};
    (packsRes.rows || []).forEach((p) => {
      packs[p.id] = {
        id: p.id,
        name: p.name,
        buildStatus: p.build_status,
        buildState: p.build_state,
        featureKeys: Array.isArray(p.feature_keys) ? p.feature_keys : [],
      };
    });

    return { groups, packs };
  }

  /**
   * Resolve sub-industry and pack ids for a new `core.business_types` UUID or legacy type UUID.
   * Returns null when unknown or belonging to a `future` sub-industry.
   */
  static async getTypeIndustry(businessTypeUuid) {
    if (!SecurityUtils.isValidUUID(String(businessTypeUuid || ''))) return null;
    const result = await SafeQuery.execute(
      `SELECT si.id AS sub_industry_id, si.status, si.default_packs,
              (SELECT array_agg(tp.pack_id ORDER BY tp.pack_id)
                 FROM core.business_type_packs tp
                WHERE tp.business_type_uuid = COALESCE(nt.business_type_uuid, lm.business_type_uuid)) AS extra_packs
         FROM (SELECT $1::uuid AS type_uuid) t
         LEFT JOIN core.business_types nt ON nt.business_type_uuid = t.type_uuid AND nt.is_active = true
         LEFT JOIN core.legacy_business_type_map lm ON lm.legacy_business_type_uuid = t.type_uuid
         JOIN core.sub_industries si ON si.id = COALESCE(nt.sub_industry_id, lm.sub_industry_id)
        WHERE si.status <> 'future'
        LIMIT 1`,
      [businessTypeUuid],
    );
    const row = result.rows[0];
    if (!row || !row.sub_industry_id) return null;
    return {
      subIndustryId: row.sub_industry_id,
      status: row.status,
      packIds: [...new Set([...(row.default_packs || []), ...(row.extra_packs || [])])],
    };
  }

  /**
   * Extra monthly/annual pack prices per plan_code from core.plan_pack_prices.
   */
  static async getPackPrices(packIds) {
    if (!Array.isArray(packIds) || packIds.length === 0) return {};
    const result = await SafeQuery.execute(
      `SELECT plan_code,
              SUM(monthly)::numeric AS monthly_extra,
              SUM(COALESCE(annual, 0))::numeric AS annual_extra
         FROM core.plan_pack_prices
        WHERE pack_id = ANY($1::text[])
        GROUP BY plan_code`,
      [packIds],
    );
    const out = {};
    (result.rows || []).forEach((r) => {
      out[r.plan_code] = {
        monthly: Number(r.monthly_extra) || 0,
        annual: Number(r.annual_extra) || 0,
      };
    });
    return out;
  }
}

module.exports = IndustryModel;

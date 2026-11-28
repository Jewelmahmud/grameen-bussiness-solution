/**
 * Loads bangladesh_erp_industry_taxonomy.json (source of truth) and the reviewed mapping of the
 * old business types (schemas/data/legacy-business-type-map.json) into the core.* taxonomy tables
 * of migration 011. Idempotent (upserts, never deletes), so it is safe to run on every deploy.
 * buildSeed is pure; seedTaxonomy only sends what buildSeed produced.
 */
const fs = require('fs');
const path = require('path');

const TAXONOMY_FILE = process.env.TAXONOMY_FILE
  || path.join(__dirname, '..', '..', '..', 'bangladesh_erp_industry_taxonomy.json');
const MAPPING_FILE = path.join(__dirname, '..', '..', 'schemas', 'data', 'legacy-business-type-map.json');
const BN_FILE = path.join(__dirname, '..', '..', 'schemas', 'data', 'taxonomy-bn.json');

const loadBnTypes = () => {
  try {
    return JSON.parse(fs.readFileSync(BN_FILE, 'utf8')).businessTypes || {};
  } catch {
    return {};
  }
};

const slugOf = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

function buildState(sentence) {
  const s = String(sentence || '').trim().toLowerCase();
  if (s.startsWith('partial')) return 'partial';
  if (s.startsWith('not built')) return 'not_built';
  if (s.startsWith('built')) return 'built';
  if (s.startsWith('unknown')) return 'unknown';
  return 'not_built';
}

const fail = (message) => { throw new Error(`Taxonomy seed: ${message}`); };

/** Rows for every table, validated: a dangling pack, sub-industry or business type throws. */
function buildSeed(taxonomy, legacyMap, registry) {
  const groups = [];
  const subIndustries = [];
  const businessTypes = [];
  const bnTypes = loadBnTypes();
  taxonomy.industry_groups.forEach((g, gi) => {
    groups.push({ id: g.id, code: g.code, name: g.name, status: g.status, sort_order: gi + 1 });
    g.sub_industries.forEach((s) => {
      subIndustries.push({
        id: s.id, group_id: g.id, name: s.name, status: s.status,
        default_packs: s.default_capability_packs || [], sort_order: subIndustries.length + 1,
      });
      s.business_types.forEach((name) => {
        const code = slugOf(name);
        businessTypes.push({ code, name, name_bn: bnTypes[code] || null, sub_industry_id: s.id });
      });
    });
  });

  const packs = taxonomy.capability_packs.map((p) => ({
    id: p.id,
    name: p.name,
    build_status: p.build_status,
    build_state: buildState(p.build_status),
    feature_keys: (registry.PACK_FEATURES[p.id]) || [],
    typical_users: p.typical_users || [],
  }));

  const packIds = new Set(packs.map((p) => p.id));
  subIndustries.forEach((s) => s.default_packs.forEach((p) => { if (!packIds.has(p)) fail(`${s.id} lists unknown pack ${p}`); }));
  const subIds = new Set(subIndustries.map((s) => s.id));

  const typeByName = new Map();
  businessTypes.forEach((t) => {
    if (typeByName.has(t.name)) fail(`business type "${t.name}" is listed twice`);
    typeByName.set(t.name, t);
  });
  if (new Set(businessTypes.map((t) => t.code)).size !== businessTypes.length) fail('two business types share a code');

  const typePacks = [];
  (taxonomy.business_type_overrides || []).forEach((o) => {
    const type = typeByName.get(o.business_type);
    if (!type) fail(`override for unknown business type "${o.business_type}"`);
    if (type.sub_industry_id !== o.sub_industry) fail(`override of "${o.business_type}" names ${o.sub_industry}, the type is in ${type.sub_industry_id}`);
    o.extra_capability_packs.forEach((p) => {
      if (!packIds.has(p)) fail(`override of "${o.business_type}" lists unknown pack ${p}`);
      typePacks.push({ business_type: o.business_type, pack_id: p });
    });
  });

  const legacy = (legacyMap.mappings || []).map((m) => {
    if (!subIds.has(m.sub_industry)) fail(`"${m.name}" maps to unknown sub-industry ${m.sub_industry}`);
    if (m.business_type && !typeByName.has(m.business_type)) fail(`"${m.name}" maps to unknown business type ${m.business_type}`);
    return {
      name: m.name, sub_industry_id: m.sub_industry, business_type: m.business_type || null,
      confidence: m.confidence, note: m.note || null,
    };
  });

  return { groups, subIndustries, packs, businessTypes, typePacks, legacy };
}

/** Markdown for the owner: uncertain rows first, then everything. Deterministic (a test compares the committed file). */
function buildReview(legacyMap, taxonomy) {
  const subName = new Map();
  taxonomy.industry_groups.forEach((g) => g.sub_industries.forEach((s) => subName.set(s.id, s.name)));
  const rows = [...legacyMap.mappings].sort((a, b) => a.name.localeCompare(b.name));
  const line = (m) => `| ${m.name} | ${subName.get(m.sub_industry)} | ${m.business_type || '-'} | ${m.confidence} | ${m.note || ''} |`;
  const head = '| Old business type | Sub-industry | Taxonomy type | Confidence | Note |\n|---|---|---|---|---|';
  const uncertain = rows.filter((m) => m.confidence === 'uncertain');
  const fallback = rows.filter((m) => m.confidence === 'fallback');
  const count = (c) => rows.filter((m) => m.confidence === c).length;
  return [
    '# Phase 3: mapping of the old business types',
    '',
    `Generated from \`business-backend/schemas/data/legacy-business-type-map.json\` (taxonomy ${legacyMap.taxonomy_version}). Do not edit by hand: change the JSON and run \`node scripts/generateMappingReview.js\` in \`business-backend\`.`,
    '',
    `${rows.length} old types: ${count('exact')} exact, ${count('close')} close, ${uncertain.length} uncertain, ${fallback.length} fallback (General). Matching is by English name. Existing businesses keep their features whatever this table says; it decides the starting packs and modules of businesses created from now on.`,
    '',
    `## Uncertain (${uncertain.length}): please decide`,
    '',
    head,
    ...uncertain.map(line),
    '',
    `## Fallback to General (${fallback.length}): sub-industry is hidden at sign-up or no type fits`,
    '',
    head,
    ...fallback.map(line),
    '',
    '## All mappings',
    '',
    head,
    ...rows.map(line),
    '',
  ].join('\n');
}

const json = (rows) => JSON.stringify(rows);

/** Upsert everything. `client` is any pg client or pool. */
async function seedTaxonomy(client, { taxonomyFile = TAXONOMY_FILE, mappingFile = MAPPING_FILE } = {}) {
  const { PACK_FEATURES } = require('../plans/packs');
  const taxonomy = JSON.parse(fs.readFileSync(taxonomyFile, 'utf8'));
  const legacyMap = JSON.parse(fs.readFileSync(mappingFile, 'utf8'));
  const seed = buildSeed(taxonomy, legacyMap, { PACK_FEATURES });

  await client.query(
    `INSERT INTO core.industry_groups (id, code, name, status, sort_order)
     SELECT id, code, name, status, sort_order
     FROM json_to_recordset($1::json) AS v(id text, code text, name text, status text, sort_order int)
     ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name,
       status = EXCLUDED.status, sort_order = EXCLUDED.sort_order`,
    [json(seed.groups)],
  );
  await client.query(
    `INSERT INTO core.capability_packs (id, name, build_status, build_state, feature_keys, typical_users)
     SELECT id, name, build_status, build_state, feature_keys, typical_users
     FROM json_to_recordset($1::json) AS v(id text, name text, build_status text, build_state text, feature_keys text[], typical_users text[])
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, build_status = EXCLUDED.build_status,
       build_state = EXCLUDED.build_state, feature_keys = EXCLUDED.feature_keys, typical_users = EXCLUDED.typical_users`,
    [json(seed.packs)],
  );
  await client.query(
    `INSERT INTO core.sub_industries (id, group_id, name, status, default_packs, sort_order)
     SELECT id, group_id, name, status, default_packs, sort_order
     FROM json_to_recordset($1::json) AS v(id text, group_id text, name text, status text, default_packs text[], sort_order int)
     ON CONFLICT (id) DO UPDATE SET group_id = EXCLUDED.group_id, name = EXCLUDED.name,
       status = EXCLUDED.status, default_packs = EXCLUDED.default_packs, sort_order = EXCLUDED.sort_order`,
    [json(seed.subIndustries)],
  );
  await client.query(
    `INSERT INTO core.business_types (code, name, name_bn, sub_industry_id)
     SELECT code, name, name_bn, sub_industry_id
     FROM json_to_recordset($1::json) AS v(code text, name text, name_bn text, sub_industry_id text)
     ON CONFLICT (name) DO UPDATE SET code = EXCLUDED.code,
       name_bn = COALESCE(EXCLUDED.name_bn, core.business_types.name_bn),
       sub_industry_id = EXCLUDED.sub_industry_id`,
    [json(seed.businessTypes)],
  );
  await client.query(
    `INSERT INTO core.business_type_packs (business_type_uuid, pack_id)
     SELECT bt.business_type_uuid, v.pack_id
     FROM json_to_recordset($1::json) AS v(business_type text, pack_id text)
     JOIN core.business_types bt ON bt.name = v.business_type
     ON CONFLICT (business_type_uuid, pack_id) DO NOTHING`,
    [json(seed.typePacks)],
  );
  await client.query(
    `INSERT INTO core.legacy_business_type_map
       (legacy_business_type_uuid, legacy_name, sub_industry_id, business_type_uuid, confidence, note)
     SELECT old.business_type_uuid, v.name, v.sub_industry_id, nt.business_type_uuid, v.confidence, v.note
     FROM json_to_recordset($1::json) AS v(name text, sub_industry_id text, business_type text, confidence text, note text)
     JOIN business.business_types old ON old.name = v.name
     LEFT JOIN core.business_types nt ON nt.name = v.business_type
     ON CONFLICT (legacy_business_type_uuid) DO UPDATE SET legacy_name = EXCLUDED.legacy_name,
       sub_industry_id = EXCLUDED.sub_industry_id, business_type_uuid = EXCLUDED.business_type_uuid,
       confidence = EXCLUDED.confidence, note = EXCLUDED.note`,
    [json(seed.legacy)],
  );
  return {
    groups: seed.groups.length, subIndustries: seed.subIndustries.length, packs: seed.packs.length,
    businessTypes: seed.businessTypes.length, typePacks: seed.typePacks.length, legacyRows: seed.legacy.length,
  };
}

/**
 * For db:migrate: seed when the taxonomy file is deployed and migration 011 has created the tables,
 * otherwise do nothing (returns null). Never throws for a missing file.
 */
async function seedIfAvailable(client, options = {}) {
  const file = options.taxonomyFile || TAXONOMY_FILE;
  if (!fs.existsSync(file)) return null;
  const check = await client.query("SELECT to_regclass('core.legacy_business_type_map') IS NOT NULL AS ok");
  if (!check.rows[0] || check.rows[0].ok !== true) return null;
  return seedTaxonomy(client, options);
}

module.exports = {
  TAXONOMY_FILE, MAPPING_FILE, slugOf, buildState, buildSeed, buildReview, seedTaxonomy, seedIfAvailable,
};

jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');
const { buildSeed, seedTaxonomy, TAXONOMY_FILE, MAPPING_FILE, slugOf, buildReview } = require('../src/taxonomy/seedTaxonomy');
const { PACK_FEATURES } = require('../src/plans/packs');

const taxonomy = JSON.parse(fs.readFileSync(TAXONOMY_FILE, 'utf8'));
const mapping = JSON.parse(fs.readFileSync(MAPPING_FILE, 'utf8'));
const seed = buildSeed(taxonomy, mapping, { PACK_FEATURES });

const allSubs = taxonomy.industry_groups.flatMap((g) => g.sub_industries);
const allTypes = allSubs.flatMap((s) => s.business_types);

describe('taxonomy file and seed rows agree', () => {
  it('has a row for every group, sub-industry and pack of the JSON', () => {
    expect(seed.groups.map((g) => g.id)).toEqual(taxonomy.industry_groups.map((g) => g.id));
    expect(seed.subIndustries.map((s) => s.id)).toEqual(allSubs.map((s) => s.id));
    expect(seed.packs.map((p) => p.id)).toEqual(taxonomy.capability_packs.map((p) => p.id));
  });

  it('keeps status and default packs of every sub-industry', () => {
    allSubs.forEach((s) => {
      const row = seed.subIndustries.find((r) => r.id === s.id);
      expect(row.status).toBe(s.status);
      expect(row.default_packs).toEqual(s.default_capability_packs);
    });
  });

  it('has one business type row per taxonomy type, in its sub-industry', () => {
    expect(seed.businessTypes).toHaveLength(allTypes.length);
    allSubs.forEach((s) => s.business_types.forEach((name) => {
      expect(seed.businessTypes.find((t) => t.name === name).sub_industry_id).toBe(s.id);
    }));
    const names = seed.businessTypes.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    const codes = seed.businessTypes.map((t) => t.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('writes the overrides of the taxonomy as business type packs', () => {
    const expected = taxonomy.business_type_overrides.flatMap((o) => o.extra_capability_packs.map((p) => `${o.business_type}|${p}`));
    expect(seed.typePacks.map((r) => `${r.business_type}|${r.pack_id}`).sort()).toEqual(expected.sort());
  });

  it('every pack id used anywhere exists, and every pack has feature keys from the registry', () => {
    const ids = new Set(seed.packs.map((p) => p.id));
    allSubs.forEach((s) => s.default_capability_packs.forEach((p) => expect(ids.has(p)).toBe(true)));
    seed.typePacks.forEach((r) => expect(ids.has(r.pack_id)).toBe(true));
    seed.packs.forEach((p) => expect(p.feature_keys).toEqual(PACK_FEATURES[p.id]));
  });

  it('every pack of the taxonomy is in the code registry and the other way round', () => {
    expect(Object.keys(PACK_FEATURES).sort()).toEqual(taxonomy.capability_packs.map((p) => p.id).sort());
  });

  it('parses the build status sentence into a state', () => {
    const state = (id) => seed.packs.find((p) => p.id === id).build_state;
    expect(state('pos_retail_operations')).toBe('partial');
    expect(state('manufacturing_production')).toBe('not_built');
    expect(state('fleet_delivery')).toBe('not_built');
    expect(state('hr_payroll_attendance')).toBe('unknown');
    expect(seed.packs.find((p) => p.id === 'cold_storage').build_status).toBe('not built');
  });

  it('refuses a taxonomy with a dangling pack', () => {
    const bad = JSON.parse(JSON.stringify(taxonomy));
    bad.industry_groups[0].sub_industries[0].default_capability_packs.push('ghost_pack');
    expect(() => buildSeed(bad, mapping, { PACK_FEATURES })).toThrow(/ghost_pack/);
  });

  it('refuses a mapping to an unknown sub-industry or business type', () => {
    const bad = { mappings: [{ name: 'X', sub_industry: 'nope', business_type: null, confidence: 'exact' }] };
    expect(() => buildSeed(taxonomy, bad, { PACK_FEATURES })).toThrow(/nope/);
    const bad2 = { mappings: [{ name: 'X', sub_industry: 'general_universal_erp', business_type: 'No such type', confidence: 'exact' }] };
    expect(() => buildSeed(taxonomy, bad2, { PACK_FEATURES })).toThrow(/No such type/);
  });

  it('slugOf makes stable ascii codes', () => {
    expect(slugOf('Retail pharmacies (medicine shops)')).toBe('retail_pharmacies_medicine_shops');
    expect(slugOf('C&F and customs clearing agents')).toBe('c_f_and_customs_clearing_agents');
  });
});

describe('legacy business type mapping', () => {
  const schema = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'sql', 'schema.sql'), 'utf8').split(/\r?\n/);
  // names seeded into business.business_types by schema.sql (two INSERT lists: ('Name', ...) and (61, 'Name', ...))
  const schemaNames = [];
  let on = false;
  schema.forEach((line) => {
    if (/^INSERT INTO business\.business_types/.test(line)) { on = true; return; }
    if (!on) return;
    const m = /^\s*\(\s*(?:\d+\s*,\s*)?'((?:[^']|'')+)'/.exec(line);
    if (m) schemaNames.push(m[1].replace(/''/g, "'"));
    if (/;\s*$/.test(line) || /^(ON CONFLICT|\) AS v)/.test(line.trim())) on = false;
  });

  it('read some names from schema.sql (guards the parser itself)', () => {
    expect(schemaNames.length).toBeGreaterThan(150);
    expect(schemaNames).toEqual(expect.arrayContaining(['Mobile Shop', 'Pharmacy', 'Crop Farming']));
  });

  it('covers every business type name of schema.sql exactly once', () => {
    const mapped = mapping.mappings.map((m) => m.name);
    expect(new Set(mapped).size).toBe(mapped.length);
    expect(schemaNames.filter((n) => !mapped.includes(n))).toEqual([]);
  });

  it('every target exists, confidence is known, and doubtful rows carry a reason', () => {
    const subs = new Set(allSubs.map((s) => s.id));
    mapping.mappings.forEach((m) => {
      expect(subs.has(m.sub_industry)).toBe(true);
      expect(['exact', 'close', 'uncertain', 'fallback']).toContain(m.confidence);
      if (m.business_type) expect(allTypes).toContain(m.business_type);
      if (m.confidence === 'uncertain' || m.confidence === 'fallback') expect(m.note).toBeTruthy();
    });
  });

  it('a business type linked to a taxonomy type sits in that type\'s sub-industry', () => {
    mapping.mappings.filter((m) => m.business_type).forEach((m) => {
      expect(seed.businessTypes.find((t) => t.name === m.business_type).sub_industry_id).toBe(m.sub_industry);
    });
  });

  it('never maps an old type to a hidden (future) sub-industry', () => {
    const future = new Set(allSubs.filter((s) => s.status === 'future').map((s) => s.id));
    mapping.mappings.forEach((m) => expect(future.has(m.sub_industry)).toBe(false));
  });

  it('keeps the shops of the retail profile in retail and the mobile shop in electronics', () => {
    const sub = (n) => mapping.mappings.find((m) => m.name === n).sub_industry;
    ['Grocery Shop', 'General Store', 'Clothing Store', 'Super Shop', 'Supermarket'].forEach((n) => expect(sub(n)).toBe('retail_supermarkets_ecommerce'));
    expect(sub('Pharmacy')).toBe('pharmacy_medical_retail');
    expect(sub('Mobile Shop')).toBe('electronics_technology_telecom_retail');
    expect(sub('Wholesale Store')).toBe('wholesale_distribution_import_export');
  });

  it('review file text lists uncertain rows first', () => {
    const text = buildReview(mapping, taxonomy);
    expect(text).toMatch(/Uncertain/);
    expect(text.indexOf('Uncertain')).toBeLessThan(text.indexOf('All mappings'));
    expect(text).toContain('Mobile Shop');
  });

  it('the committed review file is up to date with the mapping', () => {
    const file = path.join(__dirname, '..', '..', 'business-frontend', 'docs', 'phase3-business-type-mapping.md');
    expect(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).toBe(buildReview(mapping, taxonomy));
  });
});

describe('seedTaxonomy(client)', () => {
  const run = async () => {
    const calls = [];
    const client = { query: jest.fn(async (text, values) => { calls.push({ text, values }); return { rows: [], rowCount: 0 }; }) };
    await seedTaxonomy(client);
    return calls;
  };

  it('upserts every table, in dependency order, and never deletes', async () => {
    const calls = await run();
    const sql = calls.map((c) => c.text).join('\n');
    expect(sql).not.toMatch(/\bDELETE\b|\bTRUNCATE\b|\bDROP\b/i);
    const at = (t) => calls.findIndex((c) => c.text.includes(t));
    ['core.industry_groups', 'core.capability_packs', 'core.sub_industries', 'core.business_types', 'core.business_type_packs', 'core.legacy_business_type_map']
      .forEach((t) => expect(at(t)).toBeGreaterThanOrEqual(0));
    expect(at('core.industry_groups')).toBeLessThan(at('core.sub_industries'));
    expect(at('core.capability_packs')).toBeLessThan(at('core.sub_industries'));
    expect(at('core.sub_industries')).toBeLessThan(at('core.business_types'));
    expect(at('INTO core.business_types')).toBeLessThan(at('core.legacy_business_type_map'));
    calls.forEach((c) => expect(c.text).toMatch(/ON CONFLICT/));
  });

  it('is repeatable: the second run sends the same statements and values', async () => {
    const a = await run();
    const b = await run();
    expect(b).toEqual(a);
  });

  it('sends one row per taxonomy entity', async () => {
    const calls = await run();
    // each statement takes its rows as one JSON text parameter
    const rowsFor = (t) => JSON.parse(calls.find((c) => c.text.includes(t)).values[0]);
    expect(rowsFor('INTO core.sub_industries')).toHaveLength(allSubs.length);
    expect(rowsFor('INTO core.capability_packs')).toHaveLength(taxonomy.capability_packs.length);
    expect(rowsFor('INTO core.business_types')).toHaveLength(allTypes.length);
    expect(rowsFor('INTO core.legacy_business_type_map')).toHaveLength(mapping.mappings.length);
    expect(rowsFor('INTO core.sub_industries')[0].default_packs).toEqual(allSubs[0].default_capability_packs);
  });
});

describe('seedIfAvailable(client) (used by db:migrate)', () => {
  const { seedIfAvailable } = require('../src/taxonomy/seedTaxonomy');

  it('skips quietly when the taxonomy file is not deployed next to the backend', async () => {
    const client = { query: jest.fn() };
    await expect(seedIfAvailable(client, { taxonomyFile: path.join(__dirname, 'no-such-file.json') })).resolves.toBeNull();
    expect(client.query).not.toHaveBeenCalled();
  });

  it('skips when migration 011 has not created the tables yet', async () => {
    const client = { query: jest.fn(async () => ({ rows: [{ ok: false }] })) };
    await expect(seedIfAvailable(client)).resolves.toBeNull();
    expect(client.query).toHaveBeenCalledTimes(1);
  });

  it('seeds when the file and the tables exist', async () => {
    const client = { query: jest.fn(async (text) => (/to_regclass/.test(text) ? { rows: [{ ok: true }] } : { rows: [] })) };
    const counts = await seedIfAvailable(client);
    expect(counts.subIndustries).toBe(allSubs.length);
  });
});

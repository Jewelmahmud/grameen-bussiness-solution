const fs = require('fs');
const path = require('path');
const { listMigrations } = require('../src/database/migrations');

const file = path.join(__dirname, '..', 'schemas', 'migrations', '011_industry_taxonomy.sql');
const sql = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/[ \t]+/g, ' ') : '';

describe('011_industry_taxonomy.sql', () => {
  it('is picked up by the migration runner after 010', () => {
    const versions = listMigrations().map((m) => m.version);
    expect(versions).toContain('011_industry_taxonomy');
    expect(versions.indexOf('011_industry_taxonomy')).toBeGreaterThan(versions.indexOf('010_tenant_members'));
  });

  it.each([
    'core.industry_groups', 'core.sub_industries', 'core.capability_packs', 'core.business_types',
    'core.business_type_packs', 'core.legacy_business_type_map', 'core.plan_pack_prices',
  ])('creates %s only if missing', (table) => {
    expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
  });

  it.each([
    'status VARCHAR(20) NOT NULL CHECK (status IN (\'available\', \'planned\', \'future\'))',
    'default_packs TEXT[] NOT NULL DEFAULT \'{}\'',
    'group_id TEXT NOT NULL REFERENCES core.industry_groups(id)',
    'build_state VARCHAR(20) NOT NULL',
    'feature_keys TEXT[] NOT NULL DEFAULT \'{}\'',
    'sub_industry_id TEXT NOT NULL REFERENCES core.sub_industries(id)',
    'PRIMARY KEY (business_type_uuid, pack_id)',
    'legacy_business_type_uuid UUID PRIMARY KEY',
    'confidence VARCHAR(20) NOT NULL',
    'plan_code VARCHAR(50) NOT NULL REFERENCES core.subscription_plans(code)',
  ])('has %s', (fragment) => {
    expect(sql).toContain(fragment);
  });

  it('adds feature_mode to businesses: plan by default (existing businesses unchanged), packs allowed', () => {
    expect(sql).toMatch(/ALTER TABLE business\.businesses\s+ADD COLUMN IF NOT EXISTS feature_mode VARCHAR\(10\) NOT NULL DEFAULT 'plan'/);
    expect(sql).toMatch(/CHECK \(feature_mode IN \('plan', 'packs'\)\)/);
  });

  it('is additive: never drops, deletes, truncates or rewrites existing rows', () => {
    expect(sql).not.toMatch(/\bDROP\b/i);
    expect(sql).not.toMatch(/\bDELETE\b/i);
    expect(sql).not.toMatch(/\bTRUNCATE\b/i);
    expect(sql).not.toMatch(/\bUPDATE\b/i);
  });

  it('is idempotent: every CREATE INDEX / ADD COLUMN guards against re-runs', () => {
    (sql.match(/CREATE (UNIQUE )?INDEX [^I]/g) || []).forEach((m) => expect(m).toBeNull());
    expect(sql.match(/ADD COLUMN (?!IF NOT EXISTS)/g)).toBeNull();
  });
});

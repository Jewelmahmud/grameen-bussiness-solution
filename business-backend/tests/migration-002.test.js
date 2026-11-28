const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'schemas', 'migrations', '002_marketplace_schema.sql');
const sql = () => fs.readFileSync(FILE, 'utf8');
const statements = () => sql().split(/;\s*\n/).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean);

describe('002_marketplace_schema.sql (brings older databases up to the marketplace schema)', () => {
  it('only creates tables and indexes that do not exist yet', () => {
    const creates = statements().filter((s) => /^CREATE (TABLE|INDEX|SCHEMA|EXTENSION)/i.test(s));
    expect(creates.length).toBeGreaterThan(10);
    creates.forEach((s) => expect(s).toMatch(/^CREATE (TABLE|INDEX|SCHEMA|EXTENSION) IF NOT EXISTS/i));
  });

  it.each([
    'marketplace.categories',
    'marketplace.business_type_category_mapping',
    'marketplace.category_aliases',
    'marketplace.brands',
    'marketplace.brand_aliases',
    'catalog.category_marketplace_mapping',
    'catalog.brand_marketplace_mapping',
  ])('creates %s', (table) => {
    expect(sql()).toContain(`CREATE TABLE IF NOT EXISTS ${table} (`);
  });

  it.each([
    ['catalog.products', 'online_price'],
    ['catalog.products', 'online_description'],
    ['catalog.products', 'is_online'],
    ['catalog.products', 'is_marketplace_enabled'],
    ['catalog.products', 'marketplace_status'],
    ['business.businesses', 'business_name'],
    ['business.businesses', 'business_name_en'],
    ['business.businesses', 'logo_url'],
    ['business.businesses', 'is_marketplace_enabled'],
  ])('adds %s.%s only if missing', (table, column) => {
    expect(sql()).toMatch(new RegExp(`ALTER TABLE ${table.replace('.', '\\.')}\\s+ADD COLUMN IF NOT EXISTS ${column} `));
  });

  it('never drops or deletes data', () => {
    statements().forEach((s) => expect(s).not.toMatch(/^(DROP (TABLE|SCHEMA|COLUMN)|DELETE|TRUNCATE)/i));
    expect(sql()).not.toMatch(/DROP COLUMN/i);
  });

  it('seeds the 13 marketplace categories without failing when they already exist', () => {
    const insert = statements().find((s) => s.startsWith('INSERT INTO marketplace.categories'));
    expect(insert).toMatch(/ON CONFLICT \(slug\) DO NOTHING$/);
    ['daily-essentials', 'medicine', 'fresh-food', 'grains', 'garments', 'cosmetics', 'books', 'nursery',
      'electronics', 'chemicals', 'hardware', 'service', 'animal-feed'].forEach((slug) => expect(insert).toContain(`'${slug}'`));
  });

  it('every seed insert ignores rows that already exist', () => {
    statements().filter((s) => /^INSERT/i.test(s)).forEach((s) => expect(s).toMatch(/ON CONFLICT .* DO NOTHING$/s));
  });

  it('recreates the auto-mapping triggers safely', () => {
    expect(sql()).toMatch(/DROP TRIGGER IF EXISTS trigger_auto_map_category ON catalog\.categories/);
    expect(sql()).toMatch(/DROP TRIGGER IF EXISTS trigger_auto_map_brand ON catalog\.brands/);
  });
});

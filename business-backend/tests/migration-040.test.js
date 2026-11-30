jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');
const { listMigrations } = require('../src/database/migrations');

// The migration is read as text; nothing here connects to a database.
const load = () => fs.readFileSync(path.join(__dirname, '..', 'schemas', 'migrations', '040_business_packs.sql'), 'utf8')
  .replace(/\r\n/g, '\n')
  .replace(/--[^\n]*/g, '')
  .replace(/\s+/g, ' ');

describe('040_business_packs.sql', () => {
  it('is picked up by the migration runner right after 039', () => {
    const versions = listMigrations().map((m) => m.version);
    expect(versions).toContain('040_business_packs');
    expect(versions.indexOf('040_business_packs')).toBe(versions.indexOf('039_daraz_foundation') + 1);
  });

  it('creates the table only if missing, with one row per business and pack', () => {
    const sql = load();
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS business.business_packs');
    expect(sql).toContain('tenant_uuid UUID NOT NULL');
    expect(sql).toContain('business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE');
    expect(sql).toContain('pack_id TEXT NOT NULL');
    expect(sql).toContain('is_enabled BOOLEAN NOT NULL DEFAULT true');
    expect(sql).toContain("source VARCHAR(20) NOT NULL CHECK (source IN ('owner', 'existing_data'))");
    expect(sql).toContain('updated_by_uuid UUID');
    expect(sql).toContain('PRIMARY KEY (business_uuid, pack_id)');
  });

  it('is additive: nothing is dropped, deleted or rewritten', () => {
    const sql = load();
    expect(sql).not.toMatch(/\b(DROP|DELETE|TRUNCATE)\s+(TABLE|FROM|COLUMN)\b/i);
    expect(sql).not.toMatch(/\b(INSERT INTO|UPDATE \w|ALTER TABLE)/i);
  });
});

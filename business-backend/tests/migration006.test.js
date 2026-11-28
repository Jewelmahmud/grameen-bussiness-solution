const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'schemas', 'migrations', '006_tenant_requested_plan.sql');

describe('migration 006 tenant requested plan', () => {
  let sql;
  beforeAll(() => { sql = fs.readFileSync(FILE, 'utf8'); });

  it('adds core.tenants.requested_plan_code idempotently', () => {
    expect(sql).toMatch(/ALTER TABLE core\.tenants\s+ADD COLUMN IF NOT EXISTS requested_plan_code VARCHAR\(50\)/i);
  });

  it('never drops anything', () => {
    expect(sql).not.toMatch(/\bDROP\b/i);
  });
});

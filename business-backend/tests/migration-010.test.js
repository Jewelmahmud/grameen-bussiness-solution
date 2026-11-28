const fs = require('fs');
const path = require('path');

const sql = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'migrations', '010_tenant_members.sql'), 'utf8').replace(/[ 	]+/g, ' ');

describe('010_tenant_members.sql', () => {
  it('creates the members table only if missing', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS core\.tenant_members/);
  });

  it.each([
    'member_uuid UUID PRIMARY KEY',
    'tenant_uuid UUID NOT NULL',
    'user_uuid UUID NOT NULL',
    "role VARCHAR(20) NOT NULL CHECK (role IN ('manager', 'accountant', 'cashier', 'staff'))",
    'business_uuid UUID',
    'branch_uuid UUID',
    'warehouse_uuid UUID',
    "status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'removed'))",
    'added_by_uuid UUID',
  ])('has column %s', (col) => {
    expect(sql).toContain(col);
  });

  it('one membership per person per tenant', () => {
    expect(sql).toMatch(/UNIQUE \(tenant_uuid, user_uuid\)/);
  });

  it('finds a person\'s membership fast', () => {
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS idx_tenant_members_user\s+ON core\.tenant_members \(user_uuid\)/);
  });

  it('creates the audit log', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS core\.audit_log/);
    for (const col of ['tenant_uuid UUID NOT NULL', 'actor_uuid UUID', 'action VARCHAR', 'entity_type VARCHAR', 'entity_uuid UUID', 'details JSONB']) {
      expect(sql).toContain(col);
    }
  });

  it('never drops or deletes', () => {
    expect(sql).not.toMatch(/\bDROP\b/i);
    expect(sql).not.toMatch(/\bDELETE\b/i);
    expect(sql).not.toMatch(/\bTRUNCATE\b/i);
  });
});

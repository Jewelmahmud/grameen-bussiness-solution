const fs = require('fs');
const path = require('path');
const { FEATURES } = require('../src/plans/entitlements');

const sql = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'migrations', '003_plans_entitlements.sql'), 'utf8');

/** Pull the VALUES row for one plan code out of the upsert. */
function planRow(code) {
  const m = new RegExp(`\\('${code}',([\\s\\S]*?)\\)(,|\\s*\\nON CONFLICT)`).exec(sql);
  return m && m[1];
}

describe('003_plans_entitlements.sql', () => {
  it('creates the plans table on databases that do not have it', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS core\.subscription_plans \(/);
  });

  it.each(['limits JSONB', 'annual_amount DECIMAL', 'audience TEXT', 'is_popular BOOLEAN'])('adds %s to plans if missing', (col) => {
    expect(sql).toMatch(new RegExp(`ALTER TABLE core\\.subscription_plans\\s+ADD COLUMN IF NOT EXISTS ${col}`));
  });

  it.each([
    ['vendor_free', '0', '0', '"products": 100'],
    ['dokandar', '499', '4990', '"products": 1500'],
    ['byabshayi', '1199', '11990', '"products": null'],
    ['enterprise', '2999', '29990', '"products": null'],
  ])('defines %s at ৳%s/month, ৳%s/year with %s', (code, monthly, annual, products) => {
    const row = planRow(code);
    expect(row).toBeTruthy();
    expect(row).toContain(`, ${monthly}, ${annual},`);
    expect(row).toContain(products);
  });

  it('the free vendor plan only sells on the marketplace', () => {
    expect(planRow('vendor_free')).toContain(`'["marketplace"]'`);
  });

  it('only uses feature codes the backend knows', () => {
    const used = [...sql.matchAll(/'\[("[a-z_",\s]+)\]'/g)].flatMap((m) => JSON.parse(`[${m[1]}]`));
    expect(used.length).toBeGreaterThan(10);
    used.forEach((f) => expect(FEATURES).toContain(f));
  });

  it('updates plan rows when re-run instead of failing', () => {
    expect(sql).toMatch(/ON CONFLICT \(code\) DO UPDATE SET/);
  });

  it('retires the old plan codes without deleting them', () => {
    expect(sql).toMatch(/UPDATE core\.subscription_plans\s+SET is_active = false\s+WHERE code IN \('marketplace', 'small_business', 'medium_business', 'big_business'\)/);
  });

  it('links tenants to a plan by code', () => {
    expect(sql).toMatch(/ALTER TABLE core\.tenants\s+ADD COLUMN IF NOT EXISTS plan_code VARCHAR\(50\) REFERENCES core\.subscription_plans\(code\)/);
  });

  it('moves tenants on the old paid plans to the matching new plan, leaving others unassigned', () => {
    expect(sql).toMatch(/WHEN 'small_business' THEN 'dokandar'/);
    expect(sql).toMatch(/WHEN 'medium_business' THEN 'byabshayi'/);
    expect(sql).toMatch(/WHEN 'mid_size_business' THEN 'byabshayi'/);
    expect(sql).toMatch(/WHEN 'big_business' THEN 'enterprise'/);
    expect(sql).toMatch(/WHERE plan_code IS NULL/);
  });

  it('never drops or deletes', () => {
    expect(sql).not.toMatch(/\b(DROP (TABLE|COLUMN|SCHEMA)|DELETE FROM|TRUNCATE)\b/i);
  });
});

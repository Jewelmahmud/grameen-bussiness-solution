const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'schemas', 'migrations', '005_warranty_serials.sql');

describe('migration 005 warranty serials', () => {
  let sql;
  beforeAll(() => { sql = fs.readFileSync(FILE, 'utf8'); });

  it('only adds columns with IF NOT EXISTS', () => {
    const adds = sql.match(/ADD COLUMN[^;\n]*/gi) || [];
    expect(adds.length).toBeGreaterThanOrEqual(6);
    adds.forEach((a) => expect(a).toMatch(/ADD COLUMN IF NOT EXISTS/i));
  });

  it('only creates indexes with IF NOT EXISTS', () => {
    const idx = sql.match(/CREATE (UNIQUE )?INDEX[^\n]*/gi) || [];
    expect(idx.length).toBe(4);
    idx.forEach((i) => expect(i).toMatch(/INDEX IF NOT EXISTS/i));
  });

  it.each([
    'requires_serial', 'serial_number', 'imei', 'customer_name', 'customer_phone', 'customer_uuid',
    'idx_warranties_serial', 'idx_warranties_imei', 'idx_warranties_phone', 'uq_warranties_active_imei',
  ])('mentions %s', (name) => expect(sql).toContain(name));

  it('active-IMEI uniqueness is partial on active rows with an IMEI', () => {
    expect(sql).toMatch(/uq_warranties_active_imei[\s\S]*\(tenant_uuid, imei\)[\s\S]*WHERE imei IS NOT NULL AND status = 'active'/);
  });

  it('never drops anything', () => {
    expect(sql).not.toMatch(/\bDROP\b/i);
  });
});

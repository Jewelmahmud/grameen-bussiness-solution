/**
 * schema.sql must apply on an empty database: its API views may only read columns
 * that the tables they select from actually have.
 */
const fs = require('fs');
const path = require('path');

const SQL = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'sql', 'schema.sql'), 'utf8');

function tableColumns(table) {
  const m = SQL.match(new RegExp(`CREATE TABLE (?:IF NOT EXISTS )?${table.replace('.', '\\.')} \\(([\\s\\S]*?)\\n\\);`));
  if (!m) throw new Error(`table ${table} not found`);
  return m[1].split('\n')
    .map((l) => l.trim().match(/^([a-z_][a-z0-9_]*)\s+[A-Z]/))
    .filter(Boolean)
    .map((x) => x[1]);
}

describe('schema.sql views', () => {
  test('hr.api_employees reads only columns hr.employees has', () => {
    const cols = tableColumns('hr.employees');
    const view = SQL.match(/CREATE VIEW hr\.api_employees AS([\s\S]*?);/);
    expect(view).not.toBeNull();
    const used = [...view[1].matchAll(/\be\.([a-z_]+)/g)].map((x) => x[1]);
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((c) => !cols.includes(c))).toEqual([]);
  });

  test('business_types seeds do not collide: no fixed ids, shared names merge', () => {
    const inserts = [...SQL.matchAll(/INSERT INTO business\.business_types \(([^)]*)\)([\s\S]*?);\s*\n/g)];
    expect(inserts.length).toBe(2);
    inserts.forEach(([, columns]) => expect(columns.split(',').map((c) => c.trim())).not.toContain('id'));
    expect(inserts[1][2]).toMatch(/ON CONFLICT \(name\) DO UPDATE/);
  });

  test('payroll.api_payroll_records reads only columns payroll.payroll_records has', () => {
    const cols = tableColumns('payroll.payroll_records');
    const view = SQL.match(/CREATE VIEW payroll\.api_payroll_records AS\s*SELECT([\s\S]*?)FROM payroll\.payroll_records;/);
    expect(view).not.toBeNull();
    const used = view[1].split(',').map((s) => s.trim()).filter(Boolean);
    expect(used.filter((c) => !cols.includes(c))).toEqual([]);
  });
});

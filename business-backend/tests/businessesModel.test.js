/**
 * BusinessesModel must only write/return columns business.businesses has.
 * The English name lives in business_name_en (callers may send it as business_name_en or name).
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));
jest.mock('../src/utils/safeQuery', () => ({ execute: jest.fn() }));

const fs = require('fs');
const path = require('path');
const SafeQuery = require('../src/utils/safeQuery');
const BusinessesModel = require('../src/models/BusinessesModel');

const SQL = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'sql', 'schema.sql'), 'utf8').replace(/\r\n/g, '\n');
const table = SQL.match(/CREATE TABLE business\.businesses \(([\s\S]*?)\n\);/)[1];
const COLUMNS = table.split('\n').map((l) => l.trim().match(/^([a-z_][a-z0-9_]*)\s+[A-Za-z]/)).filter(Boolean).map((m) => m[1])
  .filter((c) => c !== 'unique')
  .concat(['feature_mode']); // added by migration 011

const TENANT = '11111111-2222-4333-8444-555555555555';
const TYPE = '11111111-2222-4333-8444-666666666666';
const BIZ = '11111111-2222-4333-8444-777777777777';

const listAfter = (sql, keyword) => {
  const m = sql.match(new RegExp(`${keyword}([\\s\\S]*?)(?:\\)\\s*VALUES|$)`));
  return m[1].replace(/[()]/g, ' ').split(',').map((s) => s.trim().split(/\s+/)[0]).filter(Boolean);
};

beforeEach(() => {
  SafeQuery.execute.mockReset();
  SafeQuery.execute.mockResolvedValue({ rows: [{ business_uuid: BIZ }] });
});

describe('BusinessesModel.create', () => {
  test('inserts and returns only real columns, English name into business_name_en', async () => {
    await BusinessesModel.create({
      tenant_uuid: TENANT, business_type_uuid: TYPE, business_name: 'টেস্ট শপ', business_name_en: 'Test Shop',
    });
    const [sql, params] = SafeQuery.execute.mock.calls[0];
    const insertCols = sql.match(/INSERT INTO business\.businesses \(([\s\S]*?)\)\s*VALUES/)[1].split(',').map((c) => c.trim());
    const returning = listAfter(sql, 'RETURNING');
    expect(insertCols.filter((c) => !COLUMNS.includes(c))).toEqual([]);
    expect(returning.filter((c) => !COLUMNS.includes(c))).toEqual([]);
    expect(params[insertCols.indexOf('business_name_en')]).toBe('Test Shop');
  });

  test('a business created now gets its features from its packs (feature_mode packs)', async () => {
    await BusinessesModel.create({ tenant_uuid: TENANT, business_type_uuid: TYPE, business_name: 'শপ', name: 'Shop' });
    const [sql, params] = SafeQuery.execute.mock.calls[0];
    expect(sql).toMatch(/feature_mode/);
    expect(sql).toMatch(/'packs'/);
    expect(params).not.toContain('packs');
  });

  test('accepts the English name as `name` too', async () => {
    await BusinessesModel.create({ tenant_uuid: TENANT, business_type_uuid: TYPE, business_name: 'শপ', name: 'Shop' });
    const [sql, params] = SafeQuery.execute.mock.calls[0];
    const insertCols = sql.match(/INSERT INTO business\.businesses \(([\s\S]*?)\)\s*VALUES/)[1].split(',').map((c) => c.trim());
    expect(params[insertCols.indexOf('business_name_en')]).toBe('Shop');
  });

  test('requires an English name', async () => {
    await expect(BusinessesModel.create({ tenant_uuid: TENANT, business_type_uuid: TYPE, business_name: 'শপ' }))
      .rejects.toThrow(/business_name_en is required/);
  });
});

describe('BusinessesModel.update', () => {
  test('writes the English name to business_name_en and returns only real columns', async () => {
    await BusinessesModel.update(BIZ, { name: 'New Name' });
    const [sql, params] = SafeQuery.execute.mock.calls[0];
    expect(sql).toMatch(/business_name_en = \$1/);
    expect(params[0]).toBe('New Name');
    expect(listAfter(sql, 'RETURNING').filter((c) => !COLUMNS.includes(c))).toEqual([]);
  });
});

describe('BusinessesModel reads business type names from both core and legacy tables', () => {
  test('getByUuid left-joins core.business_types and coalesces type names', async () => {
    await BusinessesModel.getByUuid(BIZ);
    const [sql] = SafeQuery.execute.mock.calls[0];
    expect(sql).toMatch(/LEFT JOIN core\.business_types nt/);
    expect(sql).toMatch(/COALESCE\(nt\.name,\s*bt\.name\)\s+AS\s+business_type_name/);
    expect(sql).toMatch(/COALESCE\(nt\.name_bn,\s*bt\.name_bn\)\s+AS\s+business_type_name_bn/);
  });
});

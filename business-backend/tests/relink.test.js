/**
 * Moving a database to another auth server: the accounts' GiLab ids are replaced everywhere, in one
 * transaction, and only when nothing under the new ids exists yet.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const { relink } = require('../src/database/relink');
const { rowCounts } = require('../src/database/rowCounts');
const { fakeClient } = require('./helpers/fakeClient');

const OLD = '11111111-1111-4111-8111-111111111111';
const NEW = '22222222-2222-4222-8222-222222222222';
const OLD_CO = '33333333-3333-4333-8333-333333333333';
const NEW_CO = '44444444-4444-4444-8444-444444444444';
const MAPPING = { users: { [OLD]: NEW }, companies: { [OLD_CO]: NEW_CO } };

const column = (table, name, type = 'uuid', udt = type) => ({
  table_schema: 'core', table_name: table, column_name: name, data_type: type, udt_name: udt,
});
const COLUMNS = [
  column('tenants', 'user_id'),
  column('user_cache', 'user_uuid'),
  column('tenants', 'tenant_uuid'),
  column('tenants', 'notes', 'jsonb'),
  column('tenants', 'email', 'character varying', 'varchar'),
  column('tenants', 'watchers', 'ARRAY', '_uuid'),
];

/** A database where user_id and user_uuid hold the old id and `notes` mentions it. */
function db({ present = [], updateError = null } = {}) {
  return fakeClient([
    [/FROM information_schema\.columns/, COLUMNS],
    [/FROM core\.user_cache WHERE user_uuid = ANY/, present.map((id) => ({ id }))],
    [/^SELECT count\(\*\)::int AS rows FROM "core"\."tenants" WHERE "user_id"/, [{ rows: 1 }]],
    [/^SELECT count\(\*\)::int AS rows FROM "core"\."user_cache" WHERE "user_uuid"/, [{ rows: 2 }]],
    [/WHERE "notes"::text ILIKE/, [{ rows: 3 }]],
    [/^SELECT count/, [{ rows: 0 }]],
    [/^UPDATE/, () => updateError || [{}]],
  ]);
}

const changes = (client) => client.sqls().filter((s) => /^(UPDATE|BEGIN|SET|COMMIT|ROLLBACK|DELETE|INSERT)/.test(s));

describe('relink', () => {
  it('looks only at base tables', async () => {
    const client = db();
    await relink({ client, mapping: MAPPING });
    const [list] = client.find(/FROM information_schema\.columns/);
    expect(list.sql).toContain("t.table_type = 'BASE TABLE'");
    expect(list.sql).toContain('JOIN information_schema.tables t');
  });

  it('reports what would change without changing anything', async () => {
    const client = db();
    const out = await relink({ client, mapping: MAPPING });
    expect(out.columns).toEqual([
      { table: 'core.tenants', column: 'user_id', rows: 1 },
      { table: 'core.user_cache', column: 'user_uuid', rows: 2 },
    ]);
    expect(changes(client)).toEqual([]);
    const [count] = client.find(/WHERE "user_id" = ANY/);
    expect(count.params).toEqual([[OLD, OLD_CO]]);
  });

  it('reports old ids left in text, JSON and array columns', async () => {
    const client = db();
    const out = await relink({ client, mapping: MAPPING });
    expect(out.leftovers).toEqual([{ table: 'core.tenants', column: 'notes', rows: 3 }]);
    const scanned = client.find(/ILIKE ANY/).map((c) => c.sql.match(/WHERE "(\w+)"::text/)[1]);
    expect(scanned.sort()).toEqual(['email', 'notes', 'watchers']);
    expect(client.find(/ILIKE ANY/)[0].params).toEqual([[`%${OLD}%`, `%${OLD_CO}%`]]);
  });

  it('applies every change in one transaction with references unchecked until all are made', async () => {
    const client = db();
    await relink({ client, mapping: MAPPING, apply: true });
    expect(changes(client)).toEqual([
      'BEGIN',
      "SET LOCAL session_replication_role = 'replica'",
      expect.stringMatching(/^UPDATE "core"\."tenants" AS target SET "user_id" = map\.new_id FROM unnest\(\$1::uuid\[\], \$2::uuid\[\]\) AS map\(old_id, new_id\) WHERE target\."user_id" = map\.old_id$/),
      expect.stringMatching(/^UPDATE "core"\."user_cache" AS target SET "user_uuid"/),
      'COMMIT',
    ]);
    expect(client.find(/^UPDATE/)[0].params).toEqual([[OLD, OLD_CO], [NEW, NEW_CO]]);
  });

  it('undoes everything when one change fails', async () => {
    const client = db({ updateError: new Error('boom') });
    await expect(relink({ client, mapping: MAPPING, apply: true })).rejects.toThrow('boom');
    expect(changes(client).at(-1)).toBe('ROLLBACK');
    expect(changes(client)).not.toContain('COMMIT');
  });

  it.each([false, true])('stops when a new id is already present (apply: %s): run twice, or signed in too early', async (apply) => {
    const client = db({ present: [NEW] });
    await expect(relink({ client, mapping: MAPPING, apply })).rejects.toThrow(/already present/i);
    expect(client.find(/^UPDATE/)).toEqual([]);
    expect(changes(client)).toEqual([]);
    expect(client.find(/FROM core\.user_cache WHERE user_uuid = ANY/)[0].params).toEqual([[NEW]]);
  });

  it.each([
    ['an empty mapping', { users: {}, companies: {} }],
    ['a value that is not an id', { users: { [OLD]: 'abc' } }],
    ['an old value that is not an id', { users: { abc: NEW } }],
    ['two old ids with one new id', { users: { [OLD]: NEW, [OLD_CO]: NEW } }],
    ['a new id that is also an old one', { users: { [OLD]: NEW, [NEW]: NEW_CO } }],
  ])('refuses %s before reading the database', async (_name, mapping) => {
    const client = db();
    await expect(relink({ client, mapping, apply: true })).rejects.toThrow(/mapping/i);
    expect(client.log).toEqual([]);
  });
});

describe('row counts', () => {
  it('counts every base table in order', async () => {
    const client = fakeClient([
      [/FROM information_schema\.tables/, [
        { table_schema: 'core', table_name: 'tenants' }, { table_schema: 'sales', table_name: 'orders' },
      ]],
      [/FROM "core"\."tenants"/, [{ rows: 2 }]],
      [/FROM "sales"\."orders"/, [{ rows: 6 }]],
    ]);
    await expect(rowCounts(client)).resolves.toEqual([
      { table: 'core.tenants', rows: 2 }, { table: 'sales.orders', rows: 6 },
    ]);
    expect(client.log[0].sql).toContain("table_type = 'BASE TABLE'");
    expect(client.log[0].sql).toContain('ORDER BY table_schema, table_name');
  });
});

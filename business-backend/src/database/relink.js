#!/usr/bin/env node
/**
 * Move a database to another GiLab auth server: replace the accounts' user and company ids everywhere.
 *
 *   npm run db:relink -- mapping.json            what would change (changes nothing)
 *   npm run db:relink -- mapping.json --apply    change it, in one transaction
 *
 * mapping.json: { "users": { "<old id>": "<new id>" }, "companies": { "<old id>": "<new id>" } }
 *
 * It stops if a new user id is already in the database: that means it was run before, or someone signed
 * in before it ran and now has a second, empty account. Needs a database superuser (the container's user).
 */
const fs = require('fs');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;
const tableOf = (c) => `${quote(c.table_schema)}.${quote(c.table_name)}`;
const nameOf = (c) => ({ table: `${c.table_schema}.${c.table_name}`, column: c.column_name });
const badMapping = (why) => new Error(`Bad mapping: ${why}`);

/** The mapping as two lists, checked before the database is touched. */
function planMapping(mapping) {
  const users = Object.entries(mapping?.users || {});
  const companies = Object.entries(mapping?.companies || {});
  const pairs = [...users, ...companies].map(([from, to]) => [String(from).toLowerCase(), String(to).toLowerCase()]);
  if (!pairs.length) throw badMapping('no ids to replace');
  if (!pairs.every((pair) => pair.every((id) => UUID.test(id)))) throw badMapping('every old and new value must be a UUID');
  const olds = pairs.map(([from]) => from);
  const news = pairs.map(([, to]) => to);
  if (new Set(olds).size !== olds.length) throw badMapping('an old id appears twice');
  const newUsers = news.slice(0, users.length);
  if (new Set(newUsers).size !== newUsers.length) throw badMapping('two old ids share one new id');
  if (news.some((id) => olds.includes(id))) throw badMapping('a new id is also an old id');
  return { olds, news, newUsers };
}

/** Columns of real tables (never views) that could hold an id. */
async function idColumns(client) {
  const res = await client.query(
    `SELECT c.table_schema, c.table_name, c.column_name, c.data_type, c.udt_name
     FROM information_schema.columns c
     JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE t.table_type = 'BASE TABLE' AND c.table_schema NOT IN ('pg_catalog', 'information_schema')
       AND (c.data_type IN ('uuid', 'text', 'character varying', 'json', 'jsonb') OR c.udt_name = '_uuid')
     ORDER BY c.table_schema, c.table_name, c.column_name`,
  );
  return res.rows;
}

async function assertNotPresent(client, newUsers) {
  if (!newUsers.length) return;
  const res = await client.query(
    `SELECT user_uuid::text AS id FROM core.user_cache WHERE user_uuid = ANY($1::uuid[])
     UNION SELECT user_id::text FROM core.tenants WHERE user_id = ANY($1::uuid[])`,
    [newUsers],
  );
  if (res.rows.length) {
    throw new Error(`New user id already present: ${res.rows.map((r) => r.id).join(', ')}. `
      + 'Was this already run, or did someone sign in before re-linking? Nothing was changed.');
  }
}

async function countWhere(client, columns, condition, params) {
  const found = [];
  for (const column of columns) {
    const res = await client.query(
      `SELECT count(*)::int AS rows FROM ${tableOf(column)} WHERE ${condition(quote(column.column_name))}`,
      params,
    );
    if (res.rows[0]?.rows > 0) found.push({ column, rows: res.rows[0].rows });
  }
  return found;
}

/**
 * @returns {Promise<{columns: object[], leftovers: object[]}>} `columns`: the uuid columns holding old ids
 * (changed when `apply`). `leftovers`: old ids inside text, JSON or array columns, which are not changed.
 */
async function relink({ client, mapping, apply = false }) {
  const { olds, news, newUsers } = planMapping(mapping);
  const columns = await idColumns(client);
  await assertNotPresent(client, newUsers);

  const uuidColumns = columns.filter((c) => c.data_type === 'uuid');
  const matches = await countWhere(client, uuidColumns, (name) => `${name} = ANY($1::uuid[])`, [olds]);

  if (apply) {
    await client.query('BEGIN');
    try {
      // Referencing and referenced rows change one table at a time; references hold again at the end.
      await client.query("SET LOCAL session_replication_role = 'replica'");
      for (const { column } of matches) {
        const name = quote(column.column_name);
        await client.query(
          `UPDATE ${tableOf(column)} AS target SET ${name} = map.new_id
           FROM unnest($1::uuid[], $2::uuid[]) AS map(old_id, new_id)
           WHERE target.${name} = map.old_id`,
          [olds, news],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }

  const leftovers = await countWhere(
    client,
    columns.filter((c) => c.data_type !== 'uuid'),
    (name) => `${name}::text ILIKE ANY($1::text[])`,
    [olds.map((id) => `%${id}%`)],
  );

  const report = (found) => found.map(({ column, rows }) => ({ ...nameOf(column), rows }));
  return { columns: report(matches), leftovers: report(leftovers) };
}

async function main() {
  require('dotenv').config();
  const pool = require('../config/database');
  const [file, ...flags] = process.argv.slice(2);
  if (!file) throw new Error('Usage: npm run db:relink -- mapping.json [--apply]');
  const apply = flags.includes('--apply');
  const mapping = JSON.parse(fs.readFileSync(file, 'utf8'));
  const client = await pool.connect();
  try {
    const { columns, leftovers } = await relink({ client, mapping, apply });
    console.log(apply ? 'Changed:' : 'Would change (dry run, nothing written):');
    columns.forEach((c) => console.log(`  ${c.table}.${c.column}\t${c.rows}`));
    if (!columns.length) console.log('  nothing');
    console.log('Old ids inside text or JSON (not changed):');
    leftovers.forEach((c) => console.log(`  ${c.table}.${c.column}\t${c.rows}`));
    if (!leftovers.length) console.log('  none');
  } finally {
    client.release();
    await pool.end();
  }
}

module.exports = { relink };

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

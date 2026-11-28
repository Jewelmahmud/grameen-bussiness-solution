#!/usr/bin/env node
/**
 * Rows in every table, one "schema.table<TAB>rows" line each, to compare two databases after a move.
 *   npm run db:counts
 */
const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;

async function rowCounts(client) {
  const tables = await client.query(
    `SELECT table_schema, table_name FROM information_schema.tables
     WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')
     ORDER BY table_schema, table_name`,
  );
  const counts = [];
  for (const { table_schema: schema, table_name: table } of tables.rows) {
    const res = await client.query(`SELECT count(*)::int AS rows FROM ${quote(schema)}.${quote(table)}`);
    counts.push({ table: `${schema}.${table}`, rows: res.rows[0].rows });
  }
  return counts;
}

async function main() {
  require('dotenv').config();
  const pool = require('../config/database');
  const client = await pool.connect();
  try {
    (await rowCounts(client)).forEach(({ table, rows }) => process.stdout.write(`${table}\t${rows}\n`));
  } finally {
    client.release();
    await pool.end();
  }
}

module.exports = { rowCounts };

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

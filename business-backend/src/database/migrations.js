const fs = require('fs');
const path = require('path');

/**
 * Incremental SQL migrations.
 * Files live in schemas/migrations and are named NNN_description.sql.
 * Each pending file runs in its own transaction and is recorded in
 * core.schema_migrations, so running twice is safe.
 */
const DEFAULT_DIR = path.join(__dirname, '..', '..', 'schemas', 'migrations');
const FILE_PATTERN = /^(\d{3}_[a-z0-9_]+)\.sql$/;

function listMigrations(dir = DEFAULT_DIR) {
  return fs.readdirSync(dir)
    .map((file) => FILE_PATTERN.exec(file))
    .filter(Boolean)
    .map((m) => ({ version: m[1], file: path.join(dir, m[0]) }))
    .sort((a, b) => a.version.localeCompare(b.version));
}

/**
 * @param {{client: {query: Function}, dir?: string}} options
 * @returns {Promise<string[]>} versions applied in this run
 */
async function runMigrations({ client, dir = DEFAULT_DIR }) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS core.schema_migrations (
      version VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  const { rows } = await client.query('SELECT version FROM core.schema_migrations');
  const done = new Set(rows.map((r) => r.version));

  const applied = [];
  for (const migration of listMigrations(dir)) {
    if (done.has(migration.version)) continue;
    const sql = fs.readFileSync(migration.file, 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO core.schema_migrations (version) VALUES ($1)', [migration.version]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw new Error(`Migration ${migration.version} failed: ${error.message}`);
    }
    applied.push(migration.version);
  }
  return applied;
}

module.exports = { listMigrations, runMigrations, DEFAULT_DIR };

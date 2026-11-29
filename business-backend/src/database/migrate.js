#!/usr/bin/env node
/**
 * Database migration tool.
 *
 * Applies the canonical schema (schemas/sql/schema.sql) to the configured
 * PostgreSQL database. Idempotent: skips when the schema is already present
 * (detected via core.tenants), supports --force to drop and re-apply.
 *
 * Usage:
 *   npm run db:migrate
 *   npm run db:migrate -- --force   (drops existing domain schemas first)
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('../config/database');
const { runMigrations: runIncremental } = require('./migrations');
const { seedIfAvailable } = require('../taxonomy/seedTaxonomy');

const SCHEMA_FILE = path.join(__dirname, '..', '..', 'schemas', 'sql', 'schema.sql');

const SLEEP_MS = 500;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Apply the full schema.sql (multi-statement, simple query protocol) */
async function applySchema() {
  const sql = fs.readFileSync(SCHEMA_FILE, 'utf8');
  const client = await pool.connect();
  try {
    // Multi-statement execution works best with a dedicated simple-protocol client
    await client.query(sql);
  } finally {
    client.release();
  }
}

/** Drop all domain schemas (used by reset / force) */
async function dropDomainSchemas() {
  const schemas = [
    'core', 'business', 'catalog', 'marketplace', 'inventory',
    'sales', 'delivery', 'purchasing', 'warranty', 'finance',
    'hr', 'payroll', 'reports', 'reporting', 'notification', 'integration', 'daraz',
  ];
  const client = await pool.connect();
  try {
    for (const schema of schemas) {
      await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      console.log(`  🗑  Dropped schema ${schema}`);
    }
  } finally {
    client.release();
  }
}

/** Check whether schema schema.sql was already applied */
async function schemaExists() {
  const result = await pool.query(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'core' AND table_name = 'tenants'
     ) AS exists_schema`,
  );
  return result.rows[0]?.exists_schema === true;
}

async function runMigrations({ force = false } = {}) {
  const start = Date.now();

  if (!fs.existsSync(SCHEMA_FILE)) {
    throw new Error(`Schema file not found: ${SCHEMA_FILE}`);
  }

  if (force) {
    await dropDomainSchemas();
  }

  let skipped = true;
  if (force || !(await schemaExists())) {
    // pg needs a moment after DROP statements for locks to settle
    await sleep(SLEEP_MS);
    await applySchema();
    skipped = false;
  }

  // Incremental migrations (schemas/migrations/NNN_*.sql) always run after the base schema
  const client = await pool.connect();
  let applied;
  try {
    applied = await runIncremental({ client });
    // Industry taxonomy tables (migration 011) are filled from the taxonomy JSON; idempotent.
    const seeded = await seedIfAvailable(client);
    if (seeded) console.log(`   Taxonomy seeded: ${JSON.stringify(seeded)}`);
  } finally {
    client.release();
  }

  return { skipped, applied, durationMs: Date.now() - start };
}

async function main() {
  const force = process.argv.slice(2).includes('--force');
  console.log(`🚀 Applying database schema (${SCHEMA_FILE})${force ? ' [FORCE]' : ''}...`);

  try {
    const result = await runMigrations({ force });
    if (result.skipped) {
      console.log('ℹ️  Base schema already applied.');
      console.log('   Re-apply with: npm run db:migrate -- --force');
    } else {
      console.log(`✅ Base schema applied in ${result.durationMs}ms`);
    }
    console.log(result.applied.length
      ? `✅ Applied migrations: ${result.applied.join(', ')}`
      : 'ℹ️  No pending migrations.');
    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    if (error.detail) console.error('   Detail:', error.detail);
    await pool.end().catch(() => { });
    process.exit(1);
  }
}

// Exported for reuse by db:seed / db:reset tools
module.exports = { runMigrations, dropDomainSchemas, schemaExists };

if (require.main === module) {
  main();
}

#!/usr/bin/env node
/**
 * Database seed tool.
 *
 * The canonical schema file already seeds reference data on first apply
 * (core.modules, core.subscription_plans, business/business types, master units).
 * This tool re-applies the schema when the database is empty, then verifies the
 * seeded reference data is in place.
 *
 * Usage: npm run db:seed
 */
require('dotenv').config();
const path = require('path');
const pool = require('../config/database');
const { runMigrations, schemaExists } = require('./migrate');

async function verifySeed(table, schema, expectedMin) {
  const result = await pool.query(
    `SELECT COUNT(*)::int AS count FROM ${schema}.${table}`,
  );
  const count = result.rows[0]?.count ?? 0;
  const ok = count >= expectedMin;
  console.log(`  ${ok ? '✅' : '⚠️ '} ${schema}.${table}: ${count} row(s)${ok ? '' : ` (expected >= ${expectedMin})`}`);
  return ok;
}

async function main() {
  console.log('🌱 Running database seed...');

  try {
    if (!(await schemaExists())) {
      console.log('  📐 Schema missing — applying schema first...');
      const result = await runMigrations();
      if (result.skipped) console.log('  ℹ️  Schema already present.');
    } else {
      console.log('  ℹ️  Schema present, verifying seed data.');
    }

    const checks = [
      await verifySeed('modules', 'core', 5),
      await verifySeed('subscription_plans', 'core', 3),
      await verifySeed('business_types', 'business', 1),
      await verifySeed('master_units', 'catalog', 1),
    ];

    if (checks.every(Boolean)) {
      console.log('✅ Seed verification passed');
    } else {
      console.log('⚠️  Some seeds are missing. Re-run with: npm run db:migrate -- --force');
    }
    await pool.end();
    process.exit(checks.every(Boolean) ? 0 : 1);
  } catch (error) {
    console.error('❌ Seed failed:', error.message);
    await pool.end().catch(() => { });
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

#!/usr/bin/env node
/**
 * Database reset tool.
 *
 * DROPS all domain schemas and re-applies the canonical schema
 * (schemas/sql/schema.sql). All data is lost — intended for local development.
 *
 * Usage:
 *   npm run db:reset           (interactive confirm)
 *   npm run db:reset -- --yes  (skip confirm)
 */
require('dotenv').config();
const readline = require('readline');
const pool = require('../config/database');
const { runMigrations, dropDomainSchemas } = require('./migrate');

const SLEEP_MS = 500;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function confirm(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answer = await new Promise((resolve) => {
    rl.question(`${question} [y/N] `, (input) => resolve(String(input || '').trim().toLowerCase()));
  });
  rl.close();
  return answer === 'y' || answer === 'yes';
}

async function main() {
  const skipConfirm = process.argv.slice(2).includes('--yes');

  console.log('⚠️  WARNING: this will DROP all domain schemas and their data.');
  console.log('   Schemas: core, business, catalog, marketplace, inventory, sales,');
  console.log('           delivery, purchasing, warranty, finance, hr, payroll,');
  console.log('           reports, reporting, notification, integration');

  if (process.env.CRITICAL_CONFIRMATION === 'negative') {
    console.error('❌ CRITICAL_CONFIRMATION=negative — refusing to run. Set CRITICAL_CONFIRMATION=positive in .env to enable destructive tools.');
    process.exit(1);
  }

  if (!skipConfirm && process.stdin.isTTY) {
    const proceed = await confirm('Type y to continue');
    if (!proceed) {
      console.log('Aborted. No changes made.');
      process.exit(0);
    }
  } else if (!skipConfirm) {
    console.error('Not a TTY — pass --yes to run non-interactively.');
    process.exit(1);
  }

  try {
    await dropDomainSchemas();
    await sleep(SLEEP_MS);
    const result = await runMigrations({ force: false });
    if (result.skipped) console.log('ℹ️  Schema already present (unexpected).');
    else console.log(`✅ Schema re-applied in ${result.durationMs}ms`);
    console.log('🎉 Database reset complete.');
    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Reset failed:', error.message);
    await pool.end().catch(() => { });
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

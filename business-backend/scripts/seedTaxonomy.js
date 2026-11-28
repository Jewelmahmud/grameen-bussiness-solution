#!/usr/bin/env node
/** npm run db:seed:taxonomy: loads the industry taxonomy into the core.* tables (needs migration 011). Idempotent. */
require('dotenv').config();
const pool = require('../src/config/database');
const { seedIfAvailable } = require('../src/taxonomy/seedTaxonomy');

(async () => {
  try {
    const result = await seedIfAvailable(pool);
    console.log(result ? `Taxonomy seeded: ${JSON.stringify(result)}` : 'Nothing seeded (taxonomy file missing or migration 011 not applied).');
    await pool.end();
  } catch (error) {
    console.error('Taxonomy seed failed:', error.message);
    await pool.end().catch(() => {});
    process.exit(1);
  }
})();

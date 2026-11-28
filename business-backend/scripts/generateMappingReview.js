#!/usr/bin/env node
/** Writes business-frontend/docs/phase3-business-type-mapping.md from the mapping JSON (a test checks it is current). */
const fs = require('fs');
const path = require('path');
const { TAXONOMY_FILE, MAPPING_FILE, buildReview } = require('../src/taxonomy/seedTaxonomy');

const target = path.join(__dirname, '..', '..', 'business-frontend', 'docs', 'phase3-business-type-mapping.md');
const text = buildReview(JSON.parse(fs.readFileSync(MAPPING_FILE, 'utf8')), JSON.parse(fs.readFileSync(TAXONOMY_FILE, 'utf8')));
fs.writeFileSync(target, text);
console.log(`Wrote ${target}`);

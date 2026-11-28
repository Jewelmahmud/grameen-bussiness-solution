/**
 * Starting modules of a new business (docs/implementation-plan.md S2, replaced in Phase 3).
 * The sub-industry of the business type decides which modules start switched on: the core set plus
 * what the capability packs of the sub-industry (and of the business type) add (src/plans/packs.js).
 * The owner can still change any of them later in Module Settings, and what the plan allows is a
 * separate matter (entitlements).
 *
 * General, hidden (future) sub-industries and a type nobody mapped keep every module, exactly as an
 * unmapped type always did. The old regex profiles on the English type name are gone.
 */
const { modulesForPacks } = require('../plans/packs');

const EVERY_MODULE = null;

/**
 * Module ids to switch on, or null for "every module".
 * @param {string|null} subIndustryId
 * @param {string[]|null} packIds default packs of the sub-industry plus extra packs of the type
 */
function modulesFor(subIndustryId, packIds) {
  if (!subIndustryId || subIndustryId === 'general_universal_erp') return EVERY_MODULE;
  if (!Array.isArray(packIds) || packIds.length === 0) return EVERY_MODULE;
  return modulesForPacks(packIds);
}

module.exports = { modulesFor };

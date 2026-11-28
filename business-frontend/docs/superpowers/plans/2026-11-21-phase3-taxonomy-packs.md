# Phase 3 taxonomy, packs and size tiers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline, one session). Steps use checkbox syntax. Do NOT commit or push (owner's rule); do NOT apply migration 011 to the local DB.

**Goal:** Per-business features = core + sub-industry packs + business-type packs, limited by the plan tier, with identical features for everything that exists today.

**Architecture:** Taxonomy JSON is loaded into `core.*` tables by an idempotent seed; a code registry maps packs to feature keys and starting modules; `entitlementsFromPlan(plan, business?)` applies the packs only to businesses with `feature_mode = 'packs'` (new ones); everything else keeps plan features.

**Tech Stack:** Node/Express, PostgreSQL, Jest (DB mocked with `tests/helpers/noDb`).

**Spec:** `business-frontend/docs/superpowers/specs/2026-11-21-phase3-taxonomy-packs-design.md`

## Global Constraints
- Tests first; every test file mocks the DB: `jest.mock('../src/config/database', () => require('./helpers/noDb'))`.
- Migration `011_industry_taxonomy.sql`: additive, idempotent, no DROP / DELETE / TRUNCATE.
- Baseline `npx jest --ci` in `business-backend`: 89 suites, 1210 tests, stays green.
- Preserve CRLF in existing files; write Bengali with the Write tool.
- Each SQL feature runs once on the real schema in a rolled-back transaction (scratch script in the session scratchpad).

## Review Focus
- Legacy tenant (no plan) and every plan code give identical features/limits with no business and with a `plan`-mode business.
- A `packs` business whose taxonomy rows are missing falls back to the plan's features (no lockout).
- A foreign `X-Business-Id` is still 403 at the entitlement step.
- Old type with no mapping row (type added later) → all modules, not an error.
- Seed run twice gives the same row counts.

### Task 1: Pack registry and per-business entitlements (pure)
**Files:** Create `src/plans/packs.js`, `tests/packs-registry.test.js`, `tests/entitlements-packs.test.js`; modify `src/plans/entitlements.js`.
**Interfaces:** Produces `CORE_FEATURES`, `PACK_FEATURES`, `CORE_MODULES`, `PACK_MODULES`, `featuresOfPacks(ids)`, `modulesForPacks(ids)`; `entitlementsFromPlan(plan, business?)` where `business = { featureMode, subIndustryId, packIds }`.
- [ ] Tests: `FEATURES` = CORE ∪ all PACK_FEATURES with no overlap; every plan and legacy identical without business and with `featureMode:'plan'` and with `packs` + unknown (null) sub-industry; pharmacy packs on byabshayi = core+pos+warehouses+stock_transfer+batch_expiry∩tier; retail set has no batch_expiry; supermarket extras add hr/payroll only on enterprise.
- [ ] Run, see failure; implement; run, pass.

### Task 2: Taxonomy seed builder (pure) and legacy mapping
**Files:** Create `src/taxonomy/seedTaxonomy.js`, `schemas/data/legacy-business-type-map.json`, `scripts/generateMappingReview.js`, `docs/phase3-business-type-mapping.md`; tests `tests/taxonomy-seed.test.js`, `tests/legacy-mapping.test.js`.
**Interfaces:** `buildSeed(taxonomy, legacyMap, registry) -> { groups, subIndustries, packs, businessTypes, typePacks, legacy }` (throws on dangling ids); `seedTaxonomy(client)`.
- [ ] Tests: counts equal JSON (7 groups, 24 sub-industries, 29 packs, every business type, 5 overrides); every default/override pack exists; names unique; mapping covers every English name seeded in `schema.sql` exactly once, targets exist, `uncertain` rows have a note; `seedTaxonomy` with a fake client runs the same statements twice with no DELETE.
- [ ] Implement, pass.

### Task 3: Migration 011
**Files:** Create `schemas/migrations/011_industry_taxonomy.sql`; test `tests/migration-011.test.js`.
- [ ] Tests (pattern of migration-010 test): tables, key columns, `feature_mode` column with CHECK, no DROP/DELETE/TRUNCATE, `IF NOT EXISTS` everywhere.
- [ ] Write the SQL; pass. Wire `seedTaxonomy` into `migrate.js` and `package.json` script `db:seed:taxonomy`.

### Task 4: Business industry lookup and request entitlements
**Files:** Create `src/models/BusinessIndustryModel.js`, tests `tests/business-industry-model.test.js`, `tests/entitlements-request.test.js`; modify `src/middleware/entitlements.js`, `src/routes/planRoutes.js`.
**Interfaces:** `BusinessIndustryModel.forRequest(tenantUuid, requestedBusinessId) -> { businessUuid, featureMode, subIndustryId, packIds } | null`.
- [ ] Tests: foreign business 403, bad id 400, no business → null → plan features, grandfathered business → unchanged, `/me/entitlements` carries `industry`; existing suites stay green (add the new model to their mocks if they fail).

### Task 5: New businesses get pack mode; starting modules from sub-industry
**Files:** Modify `src/onboarding/onboardingService.js`, `src/models/BusinessesModel.js`, `src/modules/businessProfiles.js`, tests `businessProfiles.test.js`, `onboardingService.test.js`, `admin-businesses-create.test.js`.
- [ ] Tests: inserts set `feature_mode 'packs'`; `modulesFor(subIndustryId)` = today's retail and wholesale sets, null for general/unknown; onboarding looks up the sub-industry through the legacy map.

### Task 6: Real schema, lint, full run, docs
- [ ] Scratch script (rolled back): apply 011 + seed; compare to JSON; mapping of every real type; new pharmacy vs grocery features through the real query; second seed run; row counts before/after.
- [ ] eslint on touched files; `npx jest --ci`.
- [ ] Update HANDOFF §5/§6/§7/test counts, worklog, memory file.

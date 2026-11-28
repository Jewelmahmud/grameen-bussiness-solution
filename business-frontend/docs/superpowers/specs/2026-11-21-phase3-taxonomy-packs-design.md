# Phase 3 design: taxonomy, capability packs and size tiers (backend)

Date 2026-11-21. Source: `docs/industry-platform-plan.md` §5 Phase 3, ADR-010, ADR-011, ADR-013, taxonomy `bangladesh_erp_industry_taxonomy.json` v1.1.0 (source of truth). The direction was decided by the owner before this session; the open calls below are mine and are listed for review. Frontend (menus built from the business's features, lazy-loaded pack screens) is Gemini's and is not part of this slice.

## Intent
One platform for every industry. What a business may use = universal core + the packs of its sub-industry + the extra packs of its business type, limited by the size tier of the owner's plan. The industry belongs to each business, so a pharmacy and a grocery of one owner get different features.

## Goals
- Load the taxonomy into tables (groups, sub-industries, packs, business types, overrides) with a seed that reads the JSON, and tests that the JSON and the tables agree.
- Map the existing business types (`business.business_types`, old ids kept) to sub-industries; list uncertain ones for the owner.
- The four plans (`vendor_free`, `dokandar`, `byabshayi`, `enterprise`) stay, same codes, now read as size tiers.
- `entitlements` are computed per business: tier ∩ (core + packs). The 12 `requireFeature` gates keep working unchanged.
- New businesses start with sub-industry defaults for modules (replaces the regex profiles).
- Everything that exists today keeps exactly the features it has (tested over every plan and the legacy tenant).

## Non-goals (later)
Frontend menu / lazy-loaded pack screens (Gemini), sign-up flow by group / sub-industry / type and billing (Phase 4), price per pack (table created empty), registries for stock movement types and posting rules (no pack needs them yet), per-business module rows (`core.tenant_modules` is still per tenant), building any pack.

## Anti-goals
No existing tenant or business loses or gains a feature. No `if (industry === ...)` in core code. Nothing in the core imports a pack. The migration never drops or deletes. The local database is not touched until the owner approves.

## Constraints
Additive idempotent migration; tests mock the DB; every SQL runs once on the real schema in a rolled-back transaction; `schema.sql` is not edited (migrate.js runs it, then every migration).

## Approaches considered
1. **A per-business `feature_mode` (chosen).** New column `business.businesses.feature_mode` (`'plan'` default, `'packs'`). `plan` = today's behaviour: the business gets every feature of the tenant's plan (so every existing business is unchanged by construction, including the test vendor and legacy tenants). `packs` = tier ∩ (core + packs); set by onboarding and by `BusinessesModel.create` for every new business. The owner or an admin can switch an existing business to `packs` later. Simple, provable by test, no guessing.
2. Give every existing business a generated "legacy" pack equal to its plan's features: no flag, but an extra pack that every later change has to carry. Rejected.
3. Recompute for every business and accept changes: breaks the owner's rule "existing businesses keep identical features".

## Design

### Tables (migration 011, schema `core`)
- `industry_groups(id text PK, code, name, status, sort_order)`.
- `sub_industries(id text PK, group_id FK, name, status available|planned|future, default_packs text[], sort_order)`. Pack ids in the array are checked by the seed and by tests (an array cannot carry an FK).
- `capability_packs(id text PK, name, build_status text (the file's sentence), build_state built|partial|not_built|unknown, feature_keys text[], typical_users text[])`. `feature_keys` come from the code registry (`src/plans/packs.js`), written by the seed.
- `business_types(business_type_uuid uuid PK, code text unique, name unique, sub_industry_id FK, is_active)`: the new list, 1 row per taxonomy business type.
- `business_type_packs(business_type_uuid, pack_id)`: the taxonomy's `business_type_overrides`.
- `legacy_business_type_map(legacy_business_type_uuid uuid PK, legacy_name, sub_industry_id FK, business_type_uuid FK null, confidence exact|close|uncertain|fallback, note)`: one row per old type, old ids kept, optional link to a new type (so "Supermarket" gets the supermarket extra packs).
- `plan_pack_prices(plan_code FK, pack_id FK, monthly, annual)`: created, empty (owner question: price per pack).
- `business.businesses.feature_mode`.

### Seed
`src/taxonomy/seedTaxonomy.js`: `buildSeed(taxonomy, legacyMap, registry)` is pure and validates (every default pack and override pack exists, every legacy target exists, ids unique); `seedTaxonomy(client)` upserts it (idempotent: ON CONFLICT DO UPDATE, never deletes) and resolves old types by name. `migrate.js` runs it after the incremental migrations; `npm run db:seed:taxonomy` runs it alone. Until it has run, the tables are empty and every business behaves as before (`plan` mode; a `packs` business with no taxonomy gets the plan's features).

### Mapping of old business types
`schemas/data/legacy-business-type-map.json` (`name`, `sub_industry`, optional `business_type`, `confidence`, `note`) plus a generated review file `docs/phase3-business-type-mapping.md` for the owner. Matching is by English name (ids differ per database). The local DB has 195 distinct names (the earlier "206" counted rows before name collisions). A name nobody fits goes to `general_universal_erp` with confidence `fallback`; doubtful ones are `uncertain` and listed first in the review file.

### Feature registry (`src/plans/packs.js`)
- `CORE_FEATURES`: marketplace, inventory, sales, purchasing, customers, khata, reports, accounting, multi_branch, sms, custom_receipt (the taxonomy's `universal_erp_core` plus what every plan already treats as basic; `marketplace` is core so the free Grameen Vendor works for every industry).
- `PACK_FEATURES`: pos_retail_operations → pos; inventory_warehouse → warehouses, stock_transfer; batch_serial_expiry → batch_expiry; warranty_repair_jobs → serial_warranty; hr_payroll_attendance → hr, payroll; online_marketplace_channel → courier; every other pack → none yet (its screens do not exist: "coming soon").
- Test: `FEATURES` = core ∪ all pack features, no feature in two places. Adding a pack later = one entry here plus its migration.
- `PACK_MODULES` / `CORE_MODULES` for the starting module set (see below).

### Entitlements
`entitlementsFromPlan(plan, business?)`: without `business` (or `feature_mode = 'plan'`, or no taxonomy data) the result is byte-identical to today. With a `packs` business: `features = plan features ∩ (CORE ∪ packs' features)`; the object gains `industry: { featureMode, subIndustryId, packs: [{id, buildState}] }`. `requireFeature` is unchanged; `loadEntitlements` now reads the request's business (`X-Business-Id`, else primary) through `BusinessIndustryModel.forRequest` (one query: validates the business against the tenant, 403 if foreign, returns feature mode, sub-industry and pack ids). `GET /me/entitlements` therefore answers per business and adds `industry`. A legacy tenant (no plan) keeps full access; platform admins are not gated.

### Starting modules (replaces `businessProfiles.js`)
`modulesFor(subIndustryId)` = `CORE_MODULES` (inventory, sales, purchase, crm, halkhata, reports) + `PACK_MODULES` of the sub-industry's default packs (inventory_warehouse none; distribution_dealer adds accounting, accounts_payable, accounts_receivable, warehouse; hr_payroll_attendance adds hr, payroll). Retail and wholesale get today's sets exactly; restaurants keep hr/payroll and gain crm/halkhata. `general_universal_erp`, `future` sub-industries and unknown types get every module, as unmapped types did. Onboarding looks the sub-industry up from the chosen old type through the legacy map.

## Done when (tests)
- Over `vendor_free`, `dokandar`, `byabshayi`, `enterprise` and the legacy tenant: features and limits identical before and after, for a `plan`-mode business and with an empty taxonomy.
- A new pharmacy business on Byabshayi gets core + pos + warehouses + stock_transfer + batch_expiry (no serial_warranty, no courier, no hr); a grocery of the same owner gets core + pos + warehouses + stock_transfer (no batch_expiry): the retail set.
- JSON and tables agree (counts, ids, default packs, overrides); mapping covers every name in `schema.sql`; migration 011 is additive; real-schema run (rolled back) green.

## Open calls for the owner (mine, not reviewed)
1. Pack feature keys above, especially `courier` under the online pack, `serial_warranty` under warranty/repair jobs and `marketplace` as core.
2. The mapping file (uncertain rows).
3. A new pharmacy or restaurant on a paid tier does not get `hr`/`payroll`/`courier` unless its sub-industry or type lists the pack (supermarkets do). Switch an existing business to `packs` only after the owner agrees.
4. Module rows are per tenant, so a second business does not get its own starting module set yet.

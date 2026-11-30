# Phase 1: Right Menu for Every Business — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every business, old or new, plan or legacy, sees only the menu and API features of its business type, and never loses a screen that holds its data.

**Architecture:** Keep the existing rule (plan tier ∩ core + packs, `entitlementsFromPlan`) and apply it to legacy tenants too. Add per-business extra packs (`business.business_packs`) that the owner or the switch script turns on. A dry-run-by-default script moves existing businesses to `packs` mode. The ERP shows core items only until permissions are known.

**Tech Stack:** Node/Express, PostgreSQL (`pg`), Jest + supertest (backend, `../business-backend`); React (CRA) + MUI (ERP, this folder).

**Spec:** `docs/superpowers/specs/2026-11-30-business-type-platform-design.md` (master plan: §0 where work stands, §5 Phase 1; accepted 2026-11-30)

## Change of decision during the build (owner, 2026-11-30)

The product is not launched, so nothing legacy is kept (master plan §8, decision 8). This replaces: the legacy
filtering rules of Tasks 3 and 6 (a tenant with no plan is now on the free plan; every business is filtered by
type), all of Task 4 (the switch script and its helpers were deleted), the `plan`-mode cases of Tasks 5 and 8,
and Steps 2-3 of Task 9.

## Global Constraints

- Test first. Backend tests start with `jest.mock('../src/config/database', () => require('./helpers/noDb'));`; `.env` points to a live database.
- Migrations are additive and repeatable (`IF NOT EXISTS`, no `DROP`, no data change). `schemas/sql/schema.sql` is not edited.
- No database change (migrate, seed, script `--apply`) without the owner's yes. Before one: `pg_dump -Fc` backup outside the repo and `npm run db:counts`. Rolled-back real-schema checks are fine.
- **No commits** unless the owner asks. Each task ends at a checkpoint instead.
- Before starting: add a row to **Active** in `docs/agent-worklog.md`; do not edit files claimed by another Active row. Work on top of the Daraz changes to `packs.js`, `entitlements.js` and `InventoryDashboard.js` (in `main` since 2026-11-30).
- Core code never names a business type or industry (ADR-010). Type differences live in the taxonomy JSON and `packs.js`.
- `business-backend/src/plans/packs.js` and `src/config/packs.js` mirror each other.
- User-facing text is Bangla, in the style of the neighbouring screen.
- A business's features in `packs` mode: core ∪ sub-industry default packs ∪ type packs ∪ enabled business packs, limited by the plan. A legacy tenant has no plan limit.
- Deploy order: `npm run db:migrate` (migration 040 + seed), then the switch script, then serve the new code. Without table 040 every gated request answers 500.
- Backend test command, run in `../business-backend`: `npx jest --ci <file>`. ERP: `$env:CI='true'; npx react-scripts test --watchAll=false --testTimeout=20000 <pattern>`.

## Review Focus

1. A business already in `packs` mode holds data in a pack that is no longer in its defaults (electronics batches) → the switch script turns that pack on. (Task 4)
2. The switch script runs twice, or after the owner switched a pack off → nothing changes, the pack stays off. (Task 4)
3. A legacy tenant with no active business → full access as before, no error. (Task 3)
4. The user changes business → the previous business's modules are never shown while the new ones load. (Task 7)
5. Old rows with no `business_uuid` (for example employees) in a tenant with several businesses → count as data for each, so nothing is hidden. (Task 4)

---

### Task 1: Taxonomy for the first business types

**Files:**
- Modify: `../bangladesh_erp_industry_taxonomy.json` and `../business-backend/taxonomy/bangladesh_erp_industry_taxonomy.json` (identical copies)
- Modify: `../business-backend/schemas/data/legacy-business-type-map.json`, `schemas/data/taxonomy-bn.json`
- Modify: `../business-backend/src/taxonomy/seedTaxonomy.js` (`buildReview` wording only)
- Regenerate: `docs/phase3-business-type-mapping.md` (`node scripts/generateMappingReview.js` in the backend)
- Test: `../business-backend/tests/taxonomy-first-types.test.js`

**Interfaces:**
- Produces: sub-industry `hardware_building_retail`; business type `Hardware shops` (code `hardware_shops`).

- [ ] **Step 1: Write the failing test**

Read the root taxonomy, the backend copy, the mapping and the Bangla file; `sub(id)` finds a sub-industry.

```js
const BASE = ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier'];
test('the two taxonomy copies are identical', () => expect(copy).toEqual(root));
test('first types start with the agreed packs', () => {
  expect(sub('pharmacy_medical_retail').default_capability_packs).toEqual([...BASE, 'batch_serial_expiry']);
  expect(sub('electronics_technology_telecom_retail').default_capability_packs).toEqual([...BASE, 'warranty_repair_jobs']);
  expect(sub('retail_supermarkets_ecommerce').default_capability_packs).toEqual([...BASE, 'promotions_loyalty', 'online_marketplace_channel']);
  expect(sub('hardware_building_retail')).toMatchObject({ status: 'available', default_capability_packs: BASE, business_types: ['Hardware shops'] });
});
test('the old Hardware Store type is a hardware shop', () => {
  expect(mapping('Hardware Store')).toMatchObject({ sub_industry: 'hardware_building_retail', business_type: 'Hardware shops', confidence: 'exact' });
});
test('Bangla names exist', () => {
  expect(bn.subIndustries.hardware_building_retail).toBe('হার্ডওয়্যার, স্যানিটারি ও নির্মাণ সামগ্রী');
  expect(bn.businessTypes.hardware_shops).toBe('হার্ডওয়্যার দোকান');
});
```

- [ ] **Step 2: Run it.** `npx jest --ci tests/taxonomy-first-types.test.js` → FAIL (no hardware sub-industry).
- [ ] **Step 3: Edit the data.** New sub-industry in group `commerce_trading_retail`, name `Hardware, sanitary & building materials retail`. Remove `batch_serial_expiry` from the electronics sub-industry. Taxonomy version `1.2.0` in the taxonomy and in `taxonomy_version` of the mapping. Remove the Hardware Store note. In `buildReview` replace "Existing businesses keep their features whatever this table says; it decides the starting packs and modules of businesses created from now on." with "It decides a business's packs and modules; the switch script moves existing businesses with an exact or close mapping." Regenerate the review file.
- [ ] **Step 4: Run** `npx jest --ci taxonomy industries-api deploy-files migration-011` → PASS. Update any older assertion that pins the old electronics packs or version.
- [ ] **Step 5: Checkpoint** (no commit).

---

### Task 2: Per-business extra packs

**Files:**
- Create: `../business-backend/schemas/migrations/040_business_packs.sql`, `src/models/BusinessPacksModel.js`
- Modify: `src/models/BusinessIndustryModel.js` (`forRequest`), `src/plans/packs.js`
- Test: `tests/migration-040.test.js`, `tests/business-packs-model.test.js`, `tests/business-industry-model.test.js`

**Interfaces:**
- Produces, in `packs.js`: `OPTIONAL_PACKS` (frozen) = `['online_marketplace_channel','promotions_loyalty','hr_payroll_attendance','distribution_dealer','batch_serial_expiry','warranty_repair_jobs']`.
- Produces, `BusinessPacksModel` (static, `db` = anything with `query()`):
  - `rows(db, businessUuid) → Promise<{packId, isEnabled, source}[]>`
  - `save(db, {tenantUuid, businessUuid, packId, isEnabled, source, userId = null}) → Promise<void>` (upsert, overwrites)
  - `addIfAbsent(db, sameArgs) → Promise<void>` (`ON CONFLICT DO NOTHING`)
  - `enableModules(db, tenantUuid, packIds) → Promise<void>`: upserts `core.tenant_modules` as enabled for `PACK_MODULES` of those packs (codes via `MODULE_ID_TO_CODE`); sends no query when there are none.
- `forRequest` keeps its shape; `packIds` now also holds the business's enabled packs.

Table `business.business_packs`: `tenant_uuid UUID NOT NULL`, `business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE`, `pack_id TEXT NOT NULL`, `is_enabled BOOLEAN NOT NULL DEFAULT true`, `source VARCHAR(20) NOT NULL CHECK (source IN ('owner','existing_data'))`, `updated_by_uuid UUID`, `created_at`, `updated_at`, `PRIMARY KEY (business_uuid, pack_id)`.

- [ ] **Step 1: Write the failing tests**

```js
// migration-040
expect(listMigrations().map((m) => m.version)).toContain('040_business_packs');
expect(sql).toContain('CREATE TABLE IF NOT EXISTS business.business_packs');
expect(sql).toContain("CHECK (source IN ('owner', 'existing_data'))");
expect(sql).not.toMatch(/\b(DROP|DELETE|TRUNCATE)\s+(TABLE|FROM|COLUMN)\b/i);
// industry model: row has default_packs ['a'], extra_packs ['b'], business_packs ['c','a']
expect((await BusinessIndustryModel.forRequest(TENANT, BIZ)).packIds).toEqual(['a', 'b', 'c']);
expect(exec.mock.calls[0][0]).toMatch(/business\.business_packs[\s\S]*is_enabled/);
// packs model, db = { query: jest.fn().mockResolvedValue({ rows: [] }) }
await BusinessPacksModel.addIfAbsent(db, args); expect(db.query.mock.calls[0][0]).toMatch(/DO NOTHING/);
await BusinessPacksModel.save(db, args);        expect(db.query.mock.calls[1][0]).toMatch(/DO UPDATE/);
db.query.mockClear();
await BusinessPacksModel.enableModules(db, TENANT, ['promotions_loyalty']); expect(db.query).not.toHaveBeenCalled();
await BusinessPacksModel.enableModules(db, TENANT, ['hr_payroll_attendance']);
expect(db.query.mock.calls[0][1]).toEqual([TENANT, ['HRM', 'PRL']]);
```

- [ ] **Step 2: Run** `npx jest --ci migration-040 business-packs-model business-industry-model` → FAIL.
- [ ] **Step 3: Implement.** The `forRequest` subquery returns column `business_packs`.
- [ ] **Step 4: Run** the same command → PASS.
- [ ] **Step 5: Checkpoint.**

---

### Task 3: Type filtering for legacy tenants

**Files:**
- Modify: `../business-backend/src/plans/entitlements.js`, `src/middleware/entitlements.js`
- Test: `tests/first-type-modules.test.js` (new), `tests/entitlements-packs.test.js`, `tests/entitlements-request.test.js`

**Interfaces:**
- `entitlementsFromPlan(null, packsBusiness)` returns `{ ...LEGACY_ENTITLEMENTS, features: <filtered>, industry: { featureMode: 'packs', subIndustryId, packs } }` (`legacy: true`, limits unchanged). Without a packs business it still returns the same `LEGACY_ENTITLEMENTS` object.
- `loadEntitlements` calls `BusinessIndustryModel.forRequest` for legacy tenants too.

- [ ] **Step 1: Write the failing tests**

`first-type-modules.test.js` builds a business from the real taxonomy JSON (`packsOf(typeName)` = sub-industry defaults + type overrides) and checks both a legacy tenant (`null`) and a plan holding every feature:

```js
const WAREHOUSE = ['pos', 'warehouses', 'stock_transfer'];
const CASES = [
  ['Retail pharmacies (medicine shops)', [...WAREHOUSE, 'batch_expiry']],
  ['Wholesale medicine businesses', [...WAREHOUSE, 'batch_expiry']],
  ['Electronics retailers', [...WAREHOUSE, 'serial_warranty']],
  ['Electrical equipment shops', [...WAREHOUSE, 'serial_warranty']],
  ['Mobile phone shops', [...WAREHOUSE, 'serial_warranty']],
  ['Hardware shops', WAREHOUSE],
  ['General stores', [...WAREHOUSE, 'promotions', 'courier']],
];
expect([...e.features].sort()).toEqual([...CORE_FEATURES, ...extra].sort());
```

Change the two old "legacy keeps full access with a packs business / never asks for a business" tests to:

```js
// entitlements-request: plan = null, business b1 = PHARMACY
expect(data.legacy).toBe(true);
expect(data.features).toContain('batch_expiry');
expect(data.features).not.toContain('restaurant');
expect(data.limits.products).toBeNull();
const res = await request(app).get('/api/v1/restaurant/tables').set(owner()).set('X-Business-Id', 'b1');
expect(res.status).toBe(403);
// legacy tenant with no active business (forRequest resolves null)
expect(data.features.length).toBe(FEATURES.length);
// legacy tenant, plan-mode business
expect(data.features.length).toBe(FEATURES.length);
```

- [ ] **Step 2: Run** `npx jest --ci first-type-modules entitlements` → FAIL.
- [ ] **Step 3: Implement** both changes; update the doc comments that say legacy tenants are never filtered.
- [ ] **Step 4: Run** the same command → PASS, then the whole backend (`npx jest --ci`). Suites that use a legacy tenant on a gated route now reach `forRequest`; give them a one-line stub resolving `null`.
- [ ] **Step 5: Checkpoint.**

---

### Task 4: Switch existing businesses

**Files:**
- Create: `../business-backend/src/plans/switchPlan.js`, `src/models/PackUsageModel.js`, `src/models/PackSwitchModel.js`, `scripts/switchBusinessTypes.js`
- Modify: `package.json` (`"db:switch-types": "node scripts/switchBusinessTypes.js"`)
- Test: `tests/switch-plan.test.js`, `tests/pack-usage-model.test.js`, `tests/switch-business-types.test.js`

**Interfaces:**
- Consumes: Task 2 `BusinessPacksModel`, Task 1 taxonomy.
- `planSwitch(business, usedPackIds, { force = false } = {}) → { action: 'switch'|'add_packs'|'review'|'none', enablePacks: string[], hiddenFeatures: string[] }`, where `business = { featureMode, subIndustryId, subStatus, match: 'taxonomy'|'exact'|'close'|'uncertain'|'fallback'|null, basePackIds: string[], packRows: {packId, isEnabled}[] }`.
- `PACK_DATA_CHECKS` and `PackUsageModel.usedPacks(db, {tenantUuid, businessUuid}) → Promise<string[]>`.
- `PackSwitchModel.listBusinesses(db)` (rows shaped as `business` above plus `tenantUuid`, `businessUuid`, `name`) and `PackSwitchModel.apply(client, business, plan)` (one transaction: `addIfAbsent` with source `existing_data`, `enableModules`, and for `switch` set `feature_mode='packs'`).
- `run(argv, { pool, log, fs }) → Promise<report[]>` exported by the script.

Rules: recognised = a sub-industry that is not `general_universal_erp` and not `future`, with `match` in `taxonomy|exact|close`. `plan` + recognised (or forced) → `switch`; `plan` otherwise → `review`; `packs` → `add_packs` when something is missing, else `none`. `enablePacks` = used − base − packs that already have a row. `hiddenFeatures` = `FEATURES` outside core ∪ features of (base ∪ enabled rows ∪ enablePacks).

Data checks (a pack counts as used when any holds; every business filter is `tenant_uuid = $1 AND (business_uuid = $2 OR business_uuid IS NULL)`; a missing table, via `to_regclass`, is skipped):

| Pack | Evidence |
|---|---|
| pos_retail_operations | `sales.orders` with `channel='pos'` |
| inventory_warehouse | more than one `inventory.warehouses`, or a `stock_movements` row with `reference_type='transfer'` in the business's warehouse |
| batch_serial_expiry | a `catalog.products` row with `batch_number`, `expiry_date` or a non-empty `attributes->'batches'` |
| warranty_repair_jobs | `warranty.warranties`, `warranty.repair_jobs` |
| hr_payroll_attendance | `hr.employees` |
| online_marketplace_channel | `channel.fcommerce_orders`; `logistics.delivery_orders` (tenant only, it has no business column) |
| promotions_loyalty | `sales.promotions`, `sales.loyalty_transactions` |
| distribution_dealer | `distribution.territories`, `distribution.dealers` |
| restaurant_kitchen | `restaurant.tables`, `restaurant.recipes` |
| precious_metals | `jewellery.transactions`, `jewellery.metal_rates` |
| appointment_queue | `appointments.bookings` |
| subscription_recurring_billing | `recurring.plans`, `recurring.subscriptions` |

Script: no flag = dry run (no write) printing per business its action, packs to enable and screens that will be hidden, then the review list. `--apply` writes. `--include=<business_uuid>` forces a reviewed business. `--report=<file>` saves JSON. `--revert=<file>` sets `feature_mode='plan'` for the businesses that report switched (extra-pack rows stay).

- [ ] **Step 1: Write the failing tests**

```js
// switch-plan: shop = plan-mode electronics, match 'exact', base = electronics packs, no rows
expect(planSwitch(shop, ['pos_retail_operations', 'hr_payroll_attendance']))
  .toMatchObject({ action: 'switch', enablePacks: ['hr_payroll_attendance'] });
expect(planSwitch(shop, []).hiddenFeatures).toEqual(expect.arrayContaining(['restaurant', 'distribution', 'precious_metals', 'courier', 'hr']));
expect(planSwitch({ ...shop, match: 'uncertain' }, []).action).toBe('review');
expect(planSwitch({ ...shop, match: 'uncertain' }, [], { force: true }).action).toBe('switch');
expect(planSwitch({ ...shop, subIndustryId: 'general_universal_erp' }, []).action).toBe('review');
expect(planSwitch({ ...shop, subIndustryId: null, match: null }, []).action).toBe('review');
// Review focus 1
expect(planSwitch({ ...shop, featureMode: 'packs' }, ['batch_serial_expiry']))
  .toMatchObject({ action: 'add_packs', enablePacks: ['batch_serial_expiry'] });
// Review focus 2
const off = { ...shop, featureMode: 'packs', packRows: [{ packId: 'batch_serial_expiry', isEnabled: false }] };
expect(planSwitch(off, ['batch_serial_expiry'])).toMatchObject({ action: 'none', enablePacks: [] });
// usage model
Object.entries(PACK_FEATURES).filter(([, f]) => f.length).forEach(([id]) => expect(PACK_DATA_CHECKS[id]).toBeDefined());
// review focus 5: every business-scoped query contains 'business_uuid IS NULL'; a null to_regclass runs no check query
// script, fake pool recording SQL
await run([], deps);          expect(writes(sql)).toEqual([]);
await run(['--apply'], deps); expect(sql).toEqual(expect.arrayContaining([expect.stringMatching(/BEGIN/), expect.stringMatching(/feature_mode = 'packs'/), expect.stringMatching(/COMMIT/)]));
// a failing business: ROLLBACK, reported with error, the next one still processed
```

- [ ] **Step 2: Run** `npx jest --ci switch pack-usage` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command → PASS.
- [ ] **Step 5: Checkpoint.**

---

### Task 5: "More features" API

**Files:**
- Create: `../business-backend/src/routes/businessFeatureRoutes.js`, `src/models/BusinessFeatureModel.js`
- Modify: `src/routes/index.js` (mount `/business-features`)
- Test: `tests/business-features-api.test.js`

**Interfaces:**
- Consumes: `OPTIONAL_PACKS`, `BusinessPacksModel`, `TenantContext.memberOf` / `resolveScope` (pattern of `businessSettingsRoutes.js`).
- `GET /api/v1/business-features` → `data: { featureMode, packs: [{ id, features: string[], enabled, included, canChange, inPlan }] }`. The list is `OPTIONAL_PACKS`. `included` = part of the type's own packs (then `enabled: true`, `canChange: false`). `inPlan` = the plan (without business) has all the pack's features; legacy → true.
- `PUT /api/v1/business-features/:packId` body `{ enabled: boolean }` → the same data. Saves with source `owner`; enabling also calls `enableModules`; disabling leaves module rows.

Errors: staff member on PUT → 403; non-boolean → 400; pack not optional or included in the type → 400; business in `plan` mode → 409 `এই ব্যবসায় সব সুবিধা চালু আছে`.

- [ ] **Step 1: Write the failing tests** (supertest, spies as in `entitlements-request.test.js`): GET for a general-store business shows `online_marketplace_channel` `{enabled: true, included: true, canChange: false}` and `hr_payroll_attendance` `{enabled: false, canChange: true}`; PUT HR on → `save` called with `{isEnabled: true, source: 'owner'}` and `enableModules` with `['hr_payroll_attendance']`; PUT off → `isEnabled: false`, `enableModules` not called; the four error cases with their status; a foreign `X-Business-Id` → 403; staff GET → 200.
- [ ] **Step 2: Run** `npx jest --ci business-features-api` → FAIL (404).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS, then the whole backend: `npx jest --ci` → PASS.
- [ ] **Step 5: Checkpoint.**

---

### Task 6: ERP applies type filtering to legacy tenants

**Files:**
- Modify: `src/config/packs.js`, `src/plan/PlanGate.js`, `src/plan/PackUnavailable.js`
- Test: `src/config/__tests__/packs.test.js`, `src/plan/__tests__/PlanGate.test.js`

**Interfaces:**
- `isPackMode(entitlements)` = has `industry.featureMode === 'packs'`, legacy or not.
- `OPTIONAL_PACKS` exported, same list as Task 2.
- `PlanGate` order: loading → outside the type (`PackUnavailable`) → not in the plan (`LockedFeature`) → children.
- `PackUnavailable` shows button `আরও সুবিধা চালু করুন` to `/business/dashboard/settings/features` when `packForFeature(feature)` is optional and the user is not staff.

- [ ] **Step 1: Write the failing tests**

```js
const LEGACY_PHARMACY = { legacy: true, features: ['inventory', 'batch_expiry'], industry: { featureMode: 'packs', subIndustryId: 'p', packs: ['batch_serial_expiry'] } };
expect(isPackMode(LEGACY_PHARMACY)).toBe(true);
expect(industryAllows(LEGACY_PHARMACY, 'restaurant')).toBe(false);
expect(isPackMode({ legacy: true, features: [] })).toBe(false);
// PlanGate with LEGACY_PHARMACY, feature 'restaurant': no 'REAL SCREEN', shows 'এই ব্যবসার ক্যাটাগরিতে অন্তর্ভুক্ত নয়', no more-features button
// feature 'courier' (optional pack): button present; same with entitlements.member set: button absent
// feature 'batch_expiry': 'REAL SCREEN'
```

- [ ] **Step 2: Run** pattern `packs PlanGate` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** pattern `packs PlanGate planFeatures UpgradePage` → PASS.
- [ ] **Step 5: Checkpoint.**

---

### Task 7: Core menu only until permissions are known

**Files:**
- Create: `src/plan/PlanLoadError.js`
- Modify: `src/contexts/PlanContext.js`, `src/config/planFeatures.js`, `src/plan/PlanGate.js`, `src/pages/inventory/InventoryDashboard.js`
- Test: `src/contexts/__tests__/PlanContext.test.js`, `src/config/__tests__/planFeatures.test.js`, `src/plan/__tests__/PlanGate.test.js`

**Interfaces:**
- `usePlan()` adds `status: 'loading'|'ready'|'error'`. `entitlements` is `null` unless it belongs to the active business. A refresh of the same business keeps data and `ready`.
- While `status !== 'ready'`, `usePlan().industryAllows(f)` is true only for `CORE_FEATURES`.
- `filterMenuByStatus(items, status)`: `ready` → unchanged; otherwise only items (and sub-items) with no feature or any core feature; empty groups removed.
- `<PlanLoadError onRetry />`: text `অনুমতির তথ্য আনা যায়নি`, button `আবার চেষ্টা করুন`.
- `PlanGate`: spinner on `loading`; on `error` a non-core feature renders `PlanLoadError`, a core one renders children.
- Dashboard menu: `filterMenuByStatus` first, then the existing industry, plan and member filters; `PlanLoadError` above the page content on `error`. The dashboard's direct `industryAllows(entitlements, …)` calls (POS buttons, payroll) use `usePlan().industryAllows`.

- [ ] **Step 1: Write the failing tests**

```js
const menu = [{ text: 'home' }, { text: 'pos', feature: 'pos' }, { text: 'sales', feature: 'sales' }, { text: 'g', subItems: [{ text: 'r', feature: 'restaurant' }] }];
expect(filterMenuByStatus(menu, 'loading').map((i) => i.text)).toEqual(['home', 'sales']);
expect(filterMenuByStatus(menu, 'ready')).toBe(menu);
// PlanContext (stable service object): never-resolving → status 'loading', industryAllows('pos') false, ('sales') true
// rejecting → 'error'; then resolving + refresh() → 'ready'
// review focus 4: business A resolved with pos, switch to B whose fetch is pending → status 'loading', entitlements null, industryAllows('pos') false
// refresh() of the same business keeps entitlements and 'ready' while pending
// PlanGate with a rejecting fetch: feature 'pos' → retry button, no 'REAL SCREEN'; feature 'sales' → 'REAL SCREEN'
```

- [ ] **Step 2: Run** pattern `PlanContext planFeatures PlanGate` → FAIL.
- [ ] **Step 3: Implement.** Keep the fetched data keyed by business id in `PlanContext`; the existing request-id guard stays.
- [ ] **Step 4: Run** the same pattern → PASS.
- [ ] **Step 5: Checkpoint.**

---

### Task 8: "More features" screen

**Files:**
- Create: `src/business/MoreFeaturesPage.js`
- Modify: `src/services/ErpApiService.js`, `src/pages/inventory/InventoryDashboard.js` (route `/settings/features`, owner-only profile menu item `আরও সুবিধা` beside staff)
- Test: `src/business/__tests__/MoreFeaturesPage.test.js`

**Interfaces:**
- Consumes: Task 5 API; `PACK_META` names; `usePlan().refresh`; `useModules().refreshModules`.
- `businessFeaturesApi.list()` and `.setPack(packId, enabled)`; `<MoreFeaturesPage api={businessFeaturesApi} />`.

Behaviour: one row per pack with `nameBn` and a switch. `included` → on, disabled, caption `আপনার ব্যবসার ধরনে অন্তর্ভুক্ত`. `!inPlan` → caption `প্ল্যান আপগ্রেড প্রয়োজন`. Switching off asks to confirm: `বন্ধ করলে স্ক্রিনটি মেনু থেকে সরে যাবে, তথ্য মুছবে না।`. After a change call `refresh()` and `refreshModules()`. `plan` mode → message `এই ব্যবসায় সব সুবিধা চালু আছে`, no switches. API errors show the server message and the switch keeps its old value.

- [ ] **Step 1: Write the failing tests** for each behaviour above with a stub `api` (assert `setPack('hr_payroll_attendance', true)`, the confirm dialog before `setPack(id, false)`, `refresh` and `refreshModules` called once, and the unchanged switch after a rejected call).
- [ ] **Step 2: Run** pattern `MoreFeaturesPage` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; then the whole ERP suite and compare failures with the run before Task 6 (14 old failures were known on 2026-11-28; no new ones). `$env:CI='true'; npm run build` compiles.
- [ ] **Step 5: Checkpoint.**

---

### Task 9: Verify on the real schema and record the decision

**Files:**
- Modify: `docs/adr/decisions.md`, `docs/HANDOFF.md`, `docs/agent-worklog.md`

- [ ] **Step 1: Rolled-back check** on the local database (script in the scratchpad): inside one transaction run 040 twice, the seed, `PackSwitchModel.listBusinesses`, `usedPacks` for each business and `apply`, map inner BEGIN/COMMIT to savepoints, then `ROLLBACK`. Expected: no error, both local mobile shops planned as `switch`, row counts unchanged afterwards.
- [ ] **Step 2: Ask the owner** for the backup and `npm run db:migrate` (applies 035-040 and the seed on this machine). On yes, run `npm run db:switch-types` (dry run) and show the report.
- [ ] **Step 3: Ask the owner** before `npm run db:switch-types -- --apply --report=<file outside the repo>`.
- [ ] **Step 4: Browser check** with both test vendors: a mobile shop's menu has POS, stock, warranty, no restaurant, distribution, jewellery, appointments or online orders; typing `/business/dashboard/restaurant` shows the unavailable page; More features turns HR on and off.
- [ ] **Step 5: Record.** ADR-013 gets a dated amendment: existing and legacy businesses are filtered by type; screens with data stay on through business packs. HANDOFF gets the deploy order. Move the worklog row to Done with test counts and what was not checked.

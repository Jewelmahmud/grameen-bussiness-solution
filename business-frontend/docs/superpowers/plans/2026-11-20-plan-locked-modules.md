# Plan-locked Dashboard Modules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Free-plan vendors see every ERP module in the menu, locked ones with a lock badge; opening a locked module shows an "unlock" page that leads to a plan-comparison upgrade page.

**Architecture:** `config/planFeatures.js` gains pure helpers (mark menu, pick plan). New `src/plan/` holds `PlanGate` (route wrapper), `LockedFeature` (unlock page), `UpgradePage`, `UnlockMoreCard`. `InventoryDashboard.js` switches from filtering to marking, renders the lock, and wraps plan-gated routes. Backend `/me/entitlements` adds `requestedPlanCode`.

**Tech Stack:** React 18 (CRA), MUI 5, react-router 6, Jest + Testing Library; Express + Jest + supertest.

**Spec:** `docs/superpowers/specs/2026-11-20-plan-locked-modules-design.md`

## Global Constraints

- Test-first for every task: failing test → watch it fail for the right reason → implement → pass.
- Backend tests never touch the DB: `jest.mock('../src/config/database', () => require('./helpers/noDb'))`, models via `jest.spyOn`.
- **No commits.** The owner controls commits; every "commit" step below is "leave uncommitted".
- Legacy tenants (`entitlements.legacy`) and unknown entitlements (`null`, still loading or failed) see nothing locked: menu unchanged, `PlanGate` renders the real screen.
- UI copy in Bangla, matching the app. Pay button text: `শীঘ্রই আসছে` (disabled).
- Upgrade route: `/business/dashboard/upgrade`, optional `?plan=<code>`.
- Backend enforcement (403 `PLAN_FEATURE_REQUIRED`) is unchanged.

Commands:
- Frontend (from `business-frontend`, PowerShell): `$env:CI='true'; npx react-scripts test --watchAll=false <path>`
- Backend (from `business-backend`): `npx jest --ci <path>`

## Review Focus

1. Entitlements `null` (loading or failed) → nothing locked, `PlanGate` shows children. Test in Task 3.
2. Legacy tenant → no `locked` flags. Test in Task 2.
3. `requestedPlanCode` is `vendor_free`, unknown, or a plan without the feature → the cheapest plan with the feature is suggested instead. Test in Task 2.
4. API plan list arrives without `planFeatures` (fallback list in use) → the cheapest plan is still found, because the fallback list carries features. Test in Task 2.
5. A feature no plan includes → the unlock page still renders (no plan card) with a working upgrade button. Test in Task 3.

---

### Task 1: Backend — `requestedPlanCode` in `/me/entitlements`

**Files:**
- Modify: `business-backend/src/models/PlanModel.js` (add method)
- Modify: `business-backend/src/routes/planRoutes.js:38-46`
- Test: `business-backend/tests/plans-api.test.js`

**Interfaces:**
- Produces: `PlanModel.getRequestedPlanCode(tenantUuid: string) -> Promise<string|null>`; `GET /api/v1/me/entitlements` → `data.requestedPlanCode: string|null`.

- [ ] **Step 1: Write the failing tests** in the `GET /api/v1/me/entitlements` describe; add `jest.spyOn(PlanModel, 'getRequestedPlanCode').mockImplementation(async () => requestedPlan)` to `beforeEach` with `let requestedPlan = null` reset there.

```js
it('returns the plan the vendor asked for at sign-up', async () => {
  requestedPlan = 'dokandar';
  const res = await request(app).get('/api/v1/me/entitlements').set(owner());
  expect(res.body.data.requestedPlanCode).toBe('dokandar');
});

it('requestedPlanCode is null when none was asked for', async () => {
  const res = await request(app).get('/api/v1/me/entitlements').set(owner());
  expect(res.body.data.requestedPlanCode).toBeNull();
});
```

- [ ] **Step 2: Run** `npx jest --ci tests/plans-api.test.js` — expected FAIL (`getRequestedPlanCode` is not a function / `undefined` received).
- [ ] **Step 3: Implement** `getRequestedPlanCode` (validate UUID like `getForTenant`; `SELECT requested_plan_code FROM core.tenants WHERE tenant_uuid = $1 LIMIT 1`; return value or `null`) and add `requestedPlanCode` to the route's `data`.
- [ ] **Step 4: Run** the same test file — expected PASS. Then full backend suite `npx jest --ci` — expected all passing (464 + 2).
- [ ] **Step 5: Leave uncommitted.**

---

### Task 2: Plan helpers — mark menu, labels, plan picking

**Files:**
- Modify: `business-frontend/src/config/planFeatures.js`
- Modify: `business-frontend/src/config/plans.js` (`FALLBACK_PLANS` gain `planFeatures`)
- Test: `business-frontend/src/config/__tests__/planFeatures.test.js`

**Interfaces:**
- Produces (all exported from `config/planFeatures.js`):
  - `FEATURE_LABELS: { [feature: string]: string }` — Bangla names: pos `পিওএস`, sales `বিক্রয়`, purchasing `ক্রয়`, customers `গ্রাহক`, khata `হালখাতা`, reports `রিপোর্ট ও বিশ্লেষণ`, accounting `হিসাব`, hr `এইচআর`, payroll `বেতন`, serial_warranty `ওয়ারেন্টি ও IMEI`, inventory `স্টক`, courier `কুরিয়ার`.
  - `MENU_FEATURES: string[]` = `['pos','sales','purchasing','customers','khata','reports','accounting','hr','serial_warranty']`.
  - `markMenuByPlan(items, entitlements) -> items` — same items, each disallowed leaf gets `locked: true`; a group (`subItems`) gets `locked: true` only when every sub-item is locked; `entitlements` null or legacy → items returned unchanged (`toEqual(items)`, no `locked` keys).
  - `lockedFeatures(entitlements, features: string[]) -> string[]` — those `planAllows` refuses; `[]` for null/legacy.
  - `cheapestPlanFor(plans, feature) -> plan|null` — among plans whose `planFeatures` include `feature`, lowest `monthly`.
  - `pickUpgradePlan(plans, feature, requestedPlanCode) -> plan|null` — the requested plan if it includes `feature`, else `cheapestPlanFor`.
- `FALLBACK_PLANS[i].planFeatures` = the feature arrays of migration `003_plans_entitlements.sql` (vendor_free `['marketplace']`; dokandar adds pos, inventory, sales, purchasing, customers, khata, reports, sms; byabshayi adds accounting, multi_branch, warehouses, batch_expiry, serial_warranty, stock_transfer; enterprise adds hr, payroll, courier, custom_receipt).

- [ ] **Step 1: Write the failing tests** (reuse the file's `FREE`, `DOKANDAR`, `items`):

```js
describe('markMenuByPlan', () => {
  it('keeps every item and locks what a free vendor lacks', () => {
    const menu = markMenuByPlan(items, FREE);
    expect(menu.map((i) => i.text)).toEqual(['Dashboard', 'Products', 'POS', 'Transactions', 'HR']);
    expect(menu.map((i) => !!i.locked)).toEqual([false, false, true, true, true]);
    expect(menu[3].subItems.map((s) => !!s.locked)).toEqual([true, true]);
  });
  it('a group with one allowed sub-item is not locked', () => {
    const menu = markMenuByPlan(items, DOKANDAR);
    expect(menu[3].locked).toBeFalsy();
    expect(menu[3].subItems.map((s) => !!s.locked)).toEqual([false, true]);
  });
  it('locks nothing while loading or for legacy tenants', () => {
    expect(markMenuByPlan(items, null)).toEqual(items);
    expect(markMenuByPlan(items, { legacy: true, features: [] })).toEqual(items);
  });
});

describe('lockedFeatures', () => {
  it('lists what the plan lacks', () => {
    expect(lockedFeatures(DOKANDAR, ['pos', 'hr', 'accounting'])).toEqual(['hr', 'accounting']);
    expect(lockedFeatures(null, ['hr'])).toEqual([]);
  });
});

describe('cheapestPlanFor / pickUpgradePlan', () => {
  it('finds the cheapest plan with the feature from the fallback list', () => {
    expect(cheapestPlanFor(FALLBACK_PLANS, 'pos').id).toBe('dokandar');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'accounting').id).toBe('byabshayi');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'hr').id).toBe('enterprise');
    expect(cheapestPlanFor(FALLBACK_PLANS, 'nope')).toBeNull();
  });
  it('prefers the plan asked for at sign-up when it has the feature', () => {
    expect(pickUpgradePlan(FALLBACK_PLANS, 'pos', 'byabshayi').id).toBe('byabshayi');
  });
  it('falls back to the cheapest when the requested plan lacks it or is unknown', () => {
    expect(pickUpgradePlan(FALLBACK_PLANS, 'accounting', 'dokandar').id).toBe('byabshayi');
    expect(pickUpgradePlan(FALLBACK_PLANS, 'pos', 'vendor_free').id).toBe('dokandar');
    expect(pickUpgradePlan(FALLBACK_PLANS, 'pos', 'gold')).toEqual(cheapestPlanFor(FALLBACK_PLANS, 'pos'));
    expect(pickUpgradePlan(FALLBACK_PLANS, 'pos', null).id).toBe('dokandar');
  });
});
```

- [ ] **Step 2: Run** `npx react-scripts test --watchAll=false src/config` — expected FAIL (`markMenuByPlan is not a function`).
- [ ] **Step 3: Implement** the exports above and `planFeatures` on `FALLBACK_PLANS`. Keep `filterMenuByPlan` and its tests.
- [ ] **Step 4: Run** `src/config` tests — expected PASS (also `plans` tests if present).
- [ ] **Step 5: Leave uncommitted.**

---

### Task 3: `PlanGate` and `LockedFeature`

**Files:**
- Create: `business-frontend/src/plan/PlanGate.js`, `business-frontend/src/plan/LockedFeature.js`
- Test: `business-frontend/src/plan/__tests__/PlanGate.test.js`

**Interfaces:**
- Consumes: `usePlan()` (`entitlements`, `allows`), `usePlans()`, `FEATURE_LABELS`, `pickUpgradePlan`, `formatPlanPrice`.
- Produces: `<PlanGate feature={string|string[]}>children</PlanGate>`; `<LockedFeature feature={string} />` (for an array, PlanGate passes the first element).
- LockedFeature content: heading `<label> আপনার বর্তমান প্ল্যানে নেই`; plan card (name + `formatPlanPrice`) from `pickUpgradePlan(plans, feature, entitlements.requestedPlanCode)`; when that plan is the requested one, chip `সাইন-আপের সময় আপনি এই প্ল্যান বেছে নিয়েছিলেন`; button `আপগ্রেড করুন` → `navigate('/business/dashboard/upgrade?plan=<code>')` (no `?plan` when no plan found). Unknown feature label → fall back to the feature code.

Test setup: `jest.mock('../../services/planService', () => ({ planService: { fetchEntitlements: jest.fn(), fetchPlans: jest.fn() } }))`; render inside `<MemoryRouter>` + `<PlanProvider service={fake}>` where `fake.fetchEntitlements` resolves the case's entitlements and `fetchPlans` rejects (so `usePlans` keeps `FALLBACK_PLANS`). Assert navigation with a `<Route path="/business/dashboard/upgrade" element={<div>UPGRADE {search}</div>} />` reading `useLocation().search`.

- [ ] **Step 1: Write the failing tests:**
  - `shows the screen when the plan includes the feature` — entitlements dokandar, `feature="pos"`, child `<div>POS SCREEN</div>` → visible.
  - `shows the unlock page instead of the screen when locked` — vendor_free, `feature="accounting"` → `POS SCREEN`-style child absent; text `হিসাব আপনার বর্তমান প্ল্যানে নেই` and `ব্যবসায়ী` visible.
  - `highlights the plan asked for at sign-up` — vendor_free with `requestedPlanCode: 'dokandar'`, `feature="pos"` → `দোকানদার` and the sign-up chip visible.
  - `upgrade button opens the upgrade page with that plan` — click `আপগ্রেড করুন` → `UPGRADE ?plan=dokandar`.
  - `shows the screen while loading or when entitlements failed` — `fetchEntitlements` never resolves (pending promise) → child visible; and rejected → child visible after `waitFor`.
  - `legacy tenant sees the screen` — `{ legacy: true, features: [] }`, `feature="hr"` → child visible.
  - `a feature no plan has still offers the upgrade page` — vendor_free, `feature="nope"` → button visible, click → `UPGRADE ` (empty search).
- [ ] **Step 2: Run** `npx react-scripts test --watchAll=false src/plan` — expected FAIL (cannot find module `../PlanGate`).
- [ ] **Step 3: Implement** both components (MUI `Paper`/`Card`, `LockIcon` from `@mui/icons-material/Lock`).
- [ ] **Step 4: Run** `src/plan` — expected PASS.
- [ ] **Step 5: Leave uncommitted.**

---

### Task 4: `UpgradePage` and `UnlockMoreCard`

**Files:**
- Create: `business-frontend/src/plan/UpgradePage.js`, `business-frontend/src/plan/UnlockMoreCard.js`
- Test: `business-frontend/src/plan/__tests__/UpgradePage.test.js`

**Interfaces:**
- Consumes: `usePlan`, `usePlans`, `lockedFeatures`, `MENU_FEATURES`, `FEATURE_LABELS`, `formatPlanPrice`, `normalizePlanId`.
- Produces: `<UpgradePage />` (route element), `<UnlockMoreCard />` (renders `null` when nothing is locked).
- UpgradePage: one card per plan (name, price, presentation `features` bullets); current plan (`entitlements.planCode`) marked `বর্তমান প্ল্যান`; selected plan = `?plan=` (normalized) else `requestedPlanCode` else the first plan with `monthly > 0`; selected card highlighted (`aria-selected="true"` or `data-selected`), clicking another card selects it; one pay button for the selected plan, disabled, text `শীঘ্রই আসছে`.
- UnlockMoreCard: title `আরও ফিচার আনলক করুন`, chips of `FEATURE_LABELS` for `lockedFeatures(entitlements, MENU_FEATURES)`, button `প্ল্যান দেখুন` → `/business/dashboard/upgrade`.

Same mock/render setup as Task 3.

- [ ] **Step 1: Write the failing tests:**
  - `marks the current plan and preselects the plan from the link` — vendor_free, URL `?plan=byabshayi` → `বর্তমান প্ল্যান` on vendor_free card; byabshayi card selected.
  - `preselects the plan asked for at sign-up when the link has none` — `requestedPlanCode: 'dokandar'` → dokandar selected.
  - `pay button is disabled and says coming soon` — button `শীঘ্রই আসছে` is disabled.
  - `clicking a card selects it` — click enterprise card → selected.
  - `UnlockMoreCard lists locked modules for a free vendor` — vendor_free → `পিওএস`, `হিসাব` visible; click `প্ল্যান দেখুন` → upgrade route.
  - `UnlockMoreCard renders nothing for legacy or full plans` — legacy and an entitlements object with all `MENU_FEATURES` → container empty.
- [ ] **Step 2: Run** `src/plan` — expected FAIL (missing modules).
- [ ] **Step 3: Implement** both components.
- [ ] **Step 4: Run** `src/plan` — expected PASS.
- [ ] **Step 5: Leave uncommitted.**

---

### Task 5: Wire into `InventoryDashboard`

**Files:**
- Modify: `business-frontend/src/pages/inventory/InventoryDashboard.js` (`:126` import, `:415` menu, `:740-828` tabs + dropdown, `:861-936` mobile drawer, `:1426-1612` routes, `:1623` `Dashboard`)

**Interfaces:**
- Consumes: `markMenuByPlan` (Task 2), `PlanGate` (Task 3), `UpgradePage`, `UnlockMoreCard` (Task 4).

- [ ] **Step 1: Menu.** Replace `filterMenuByPlan` with `markMenuByPlan` at `:415`. Wherever an item/sub-item label renders (desktop `Tab` label, Transactions dropdown `MenuItem`, mobile `ListItemText`s), when `locked` append `<LockIcon sx={{ fontSize: 14 }} />` and mute it (`opacity: 0.6` on the label/text). Locked items keep their path and click handler.
- [ ] **Step 2: Routes.** Wrap each element inside its existing `ModuleProtectedRoute` with `<PlanGate feature=…>`: `/products*` → `['inventory','marketplace']`; `/stock` → `inventory`; `/sales`, `/returns` → `sales`; `/purchase` → `purchasing`; `/warranty` → `serial_warranty`; `/contacts`, `/customers` → `customers`; `/analysis`, `/report` → `reports`; `/accounting` → `accounting`; `/hr`, `/employees` → `hr`; `/payroll` → `payroll`; `/halkhata`, `/halkhata/invitation`, `/halkhata/settings` → `khata`. Every POS route element (`:1430-1435`) → `pos`. Add `<Route path="/upgrade" element={<UpgradePage />} />` in the dashboard branch.
- [ ] **Step 3: Home.** Render `<UnlockMoreCard />` at the top of `Dashboard`'s returned content.
- [ ] **Step 4: Run** the whole frontend suite `npx react-scripts test --watchAll=false src/config src/contexts src/plan src/returns src/variants src/warranty src/pos src/onboarding src/auth` (the new suites listed in HANDOFF) — expected all passing; `npx react-scripts build` — expected "Compiled successfully" (warnings allowed, no errors).
- [ ] **Step 5: Leave uncommitted.**

---

### Task 6: Browser check and handoff

- [ ] **Step 1:** Start `grameenbazar-backend` and `grameenbazar` (preview tools). Log in as the free test vendor (`business-backend/test-account-2.local.json`, tenant on `vendor_free`, requested `dokandar`).
- [ ] **Step 2:** Check: menu shows POS/Transactions/HR/… with locks; clicking POS shows the unlock page with দোকানদার + sign-up chip; typing `/business/dashboard/accounting` shows the unlock page with ব্যবসায়ী (no 403 in network log); Upgrade → plan page with দোকানদার preselected and disabled `শীঘ্রই আসছে`; dashboard home shows the unlock card; mobile width (375) drawer shows locks. Then log in as the first test vendor (`test-account.local.json`): if its tenant has NULL `plan_code` (legacy) it must show no locks; otherwise locks must match its plan.
- [ ] **Step 3:** Update `docs/HANDOFF.md` §5 (done) and §6 (remove "Dashboard modules by plan", keep "upgrade → checkout" under the paid-plan item), and test counts.
- [ ] **Step 4: Leave uncommitted;** report to the owner.

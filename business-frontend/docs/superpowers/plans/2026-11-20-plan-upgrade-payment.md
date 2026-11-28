# Plan Upgrade Payment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A vendor picks a paid plan and monthly/yearly on the upgrade page, pays via SSLCommerz, and returns to a result page with the plan active.

**Architecture:** Backend: migration 007 adds `billing_period` to payment intents; `initiate` prices by period; one shared `applyVerifiedPayment` used by the IPN and a new success-return endpoint; public return endpoints 303-redirect to the frontend. Frontend: `src/payment/` service + result page; upgrade page gets a period toggle and a working pay button.

**Tech Stack:** Express + PostgreSQL + Jest/supertest; React 18 (CRA) + MUI 5 + react-router 6 + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-20-plan-upgrade-payment-design.md`

## Global Constraints

- Test-first for every task. Backend tests mock the DB (`jest.mock('../src/config/database', () => require('./helpers/noDb'))`, models via `jest.spyOn`).
- **No commits** (owner controls commits). **Applying migration 007 to the local DB needs the owner's OK** — ask before running it (Task 6).
- Price, plan, period and tenant come only from our DB / the intent row. From gateway POSTs, only `tran_id` and `val_id` are read.
- Periods: `'monthly'` (default) | `'annual'`. End dates: `+1 month` / `+1 year`.
- Frontend result route: `/business/dashboard/payment/result?tran_id=<id>[&outcome=fail|cancel]`.
- Backend return routes (public, form-encoded): `POST /api/v1/payment/return/success|fail|cancel`.
- Copy (Bangla): pay button `৳<amount> পরিশোধ করুন`; toggle `মাসিক` / `বার্ষিক`; paid `আপনার প্ল্যান চালু হয়েছে`; failed `পেমেন্ট সম্পন্ন হয়নি`; retry `আবার চেষ্টা করুন`; pending `পেমেন্ট যাচাই হচ্ছে…`; not found `পেমেন্ট পাওয়া যায়নি`.

Commands: backend `cd business-backend && npx jest --ci <path>`; frontend (PowerShell, in `business-frontend`) `$env:CI='true'; npx react-scripts test --watchAll=false <path>`.

## Review Focus

1. IPN and success return arrive for the same payment (either order) → plan applied once, payment row written once. Test in Task 2.
2. Success return whose `val_id` verifies a *different* `tran_id` than the posted one, or posted `tran_id` unknown → nothing applied, redirect still happens. Test in Task 2.
3. Annual chosen for a plan with `annual_amount` 0/null → 400, no intent, no gateway call. Test in Task 1.
4. Gateway unreachable during success return (verify throws) → no 500 to the browser; redirect to result page (which then shows pending). Test in Task 2.
5. Result page opened without `tran_id`, or for another tenant's payment (404) → "পেমেন্ট পাওয়া যায়নি", no crash. Test in Task 4.

---

### Task 1: Billing period in intents, initiate and plan switch

**Files:**
- Create: `business-backend/schemas/migrations/007_payment_billing_period.sql`
- Modify: `business-backend/src/models/PaymentIntentModel.js` (`create`), `business-backend/src/models/SubscriptionPlanModel.js:67-69` (select `annual_amount`), `business-backend/src/models/BusinessModel.js:639-661` (`updateSubscriptionPlan`), `business-backend/src/controllers/paymentController.js` (`initiate`, `success`), `business-backend/src/routes/paymentRoutes.js` (validate `period`)
- Test: `business-backend/tests/payment-flow.test.js`, `business-backend/tests/payment-intent-model.test.js`

**Interfaces:**
- Produces: `PaymentIntentModel.create({ ..., billingPeriod = 'monthly' })` inserts `billing_period`; `BusinessModel.updateSubscriptionPlan(tenantUuid, planCode, period = 'monthly')` — interval from a fixed map `{ monthly: '1 month', annual: '1 year' }` (unknown → monthly), passed as a parameter (`CURRENT_DATE + $3::interval`); `GET /payment/success` data adds `billingPeriod`.
- Migration 007: `ALTER TABLE core.subscription_payment_intents ADD COLUMN IF NOT EXISTS billing_period VARCHAR(10) NOT NULL DEFAULT 'monthly'` + a CHECK constraint (`billing_period IN ('monthly','annual')`) added only if missing (DO block on `pg_constraint`).

- [ ] **Step 1: Failing tests** in `payment-flow.test.js` (PLAN gains `annual_amount: '11990.00'`):
  - `charges the yearly price when the yearly period is chosen` — `{ planCode: 'big_business', period: 'annual' }` → 200; `create` called with `amount: 11990, billingPeriod: 'annual'`; `gateway.initiate` with `amount: 11990`.
  - `defaults to monthly` — no period → `create` with `billingPeriod: 'monthly'`, `amount: 1199`.
  - `refuses yearly for a plan without a yearly price` — plan `annual_amount: '0'` → 400, `create` and `gateway.initiate` not called.
  - `rejects an unknown period` — `period: 'weekly'` → 400.
  - IPN test `activates the plan…` additionally: with `INTENT.billing_period = 'annual'`, `updateSubscriptionPlan` called with `(TENANT_A, 'big_business', 'annual')`.
  - `success` test: response data includes `billingPeriod`.
  - In `payment-intent-model.test.js`: `create` passes `billing_period` value (follow the file's existing SQL-param assertion style).
- [ ] **Step 2: Run** `npx jest --ci tests/payment-flow.test.js tests/payment-intent-model.test.js` — expected FAIL on the new cases.
- [ ] **Step 3: Implement** migration file and the changes above. `initiate`: `period = req.body.period || 'monthly'`; not in the two values → 400 `'বিলিং মেয়াদ সঠিক নয়'`; annual amount from `plan.annual_amount`, `!(amount > 0)` → 400 `'এই প্ল্যানের বার্ষিক মূল্য নেই'`.
- [ ] **Step 4: Run** both files — PASS; then `npx jest --ci` — all passing.
- [ ] **Step 5: Leave uncommitted.**

---

### Task 2: Shared apply + gateway return endpoints

**Files:**
- Modify: `business-backend/src/controllers/paymentController.js`, `business-backend/src/routes/paymentRoutes.js`, `business-backend/src/routes/publicRoutes.js`, `business-backend/src/services/paymentService.js` (return URLs)
- Test: `business-backend/tests/payment-flow.test.js`, `business-backend/tests/payment-service.test.js`

**Interfaces:**
- Produces: controller method `applyVerifiedPayment(postedTranId, valId) -> Promise<'applied'|'already'|'rejected'>` — verify via `paymentService.verifyPayment({ val_id })`, require `data.tranId === postedTranId`, intent exists, currency + amount match, `markPaid` (null → `'already'`), then `updateSubscriptionPlan(intent.tenant_uuid, intent.plan_code, intent.billing_period)` + payment row. `handleIPN` uses it (`'applied'`/`'already'` → `SUCCESS`? keep current behaviour: `'applied'` → `SUCCESS`, else `FAILED`).
- Routes (public, `express.urlencoded`, exempt from the sanitize middleware like `/ipn`): `POST /return/success` → `applyVerifiedPayment(body.tran_id, body.val_id)` (errors caught, logged) then `303` to `${FRONTEND_URL}/business/dashboard/payment/result?tran_id=<enc>`; `POST /return/fail` and `/return/cancel` → no DB change, `303` to the same with `&outcome=fail|cancel`. Missing/invalid `tran_id` (not a string, > 100 chars) → `303` to result page without `tran_id`.
- `paymentService.initiatePayment`: `success_url`/`fail_url`/`cancel_url` = `${BACKEND_URL}/api/v1/payment/return/{success,fail,cancel}`.
- `publicRoutes.js`: add the three `post(...)` entries under the IPN line.

- [ ] **Step 1: Failing tests** (`describe('POST /api/v1/payment/return/*')`, no auth header):
  - `success return verifies, applies the plan once and redirects to the result page` → 303, `location` ends with `/business/dashboard/payment/result?tran_id=GB-T1`; `verify` called with `{ val_id: 'V1' }`; `updateSubscriptionPlan` once.
  - `IPN after the success return does nothing more` — `markPaid` resolves `null` on second call → `updateSubscriptionPlan` still called once overall, `createPayment` once.
  - `does not apply when the verified transaction is a different one` — verify returns `tranId: 'GB-OTHER'` → `markPaid` not called, still 303.
  - `does not apply for an unknown transaction` — `findByTranId` → null → `markPaid` not called, 303.
  - `gateway errors still redirect` — `verify` rejects → 303, `updateSubscriptionPlan` not called.
  - `fail and cancel change nothing and say why` — `/return/fail` → 303 to `…?tran_id=GB-T1&outcome=fail`; `/return/cancel` → `&outcome=cancel`; `markPaid`, `verify` not called.
  - `return endpoints need no login` (implied by the above using no auth) and `tests/default-deny.test.js` still passes.
  - In `payment-service.test.js`: the form sent to the gateway has `success_url` = `http://localhost:3040/api/v1/payment/return/success` (with `BACKEND_URL` unset), same for fail/cancel.
- [ ] **Step 2: Run** `npx jest --ci tests/payment-flow.test.js tests/payment-service.test.js tests/default-deny.test.js` — expected FAIL (404 on return routes / old URLs).
- [ ] **Step 3: Implement.** Move the IPN body into `applyVerifiedPayment`; existing IPN tests must keep passing unchanged.
- [ ] **Step 4: Run** the three files — PASS; then full `npx jest --ci` — all passing.
- [ ] **Step 5: Leave uncommitted.**

---

### Task 3: Frontend payment service + upgrade page pay button

**Files:**
- Create: `business-frontend/src/payment/paymentService.js`
- Modify: `business-frontend/src/plan/UpgradePage.js`, `business-frontend/src/config/plans.js` (add `formatPlanPriceFor(plan, period)`)
- Test: `business-frontend/src/payment/__tests__/paymentService.test.js`, `business-frontend/src/plan/__tests__/UpgradePage.test.js`, `business-frontend/src/config/__tests__/plans.test.js`

**Interfaces:**
- Produces: `createPaymentService(http, getToken)` → `{ initiate(planCode, period) -> Promise<{paymentUrl, tranId}>, status(tranId) -> Promise<{tranId, status, planCode, billingPeriod}> }` (`POST /payment/initiate` body `{ planCode, period }`, `GET /payment/success?tran_id=` with `encodeURIComponent`, both with `Authorization: Bearer <token>`); `paymentService` default instance (axios + `getApiBaseUrl()` + `localStorage accessToken`, like `planService`).
- `formatPlanPriceFor(plan, period)`: monthly → same as `formatPlanPrice`; annual → `৳<bn annual> / বছর` (free → `৳০ / আজীবন ফ্রি`).
- `UpgradePage` props: `payment = paymentService`, `redirect = (url) => window.location.assign(url)`. Toggle (`ToggleButtonGroup`, `মাসিক`/`বার্ষিক`, default monthly); cards show `formatPlanPriceFor(plan, period)`; pay button text `৳<bn amount> পরিশোধ করুন` (amount = monthly or annual of selected plan), disabled when the selected plan is free or has no price for the period, or while a request is running; click → `payment.initiate(selected.id, period)` → `redirect(paymentUrl)`; error → MUI `Alert` with the API `message` or `'পেমেন্ট শুরু করা যায়নি'`.

- [ ] **Step 1: Failing tests:**
  - paymentService: `initiate posts plan and period with the token`, `status reads the caller's payment`.
  - plans: `formatPlanPriceFor` monthly/annual/free.
  - UpgradePage (replace `pay button is disabled and says coming soon`): `pays the selected plan monthly by default` (click `৳৪৯৯ পরিশোধ করুন` with dokandar selected → `initiate('dokandar','monthly')`, `redirect('https://pay.example/s')`); `yearly toggle changes prices and the amount paid` (click `বার্ষিক` → button `৳৪,৯৯০ পরিশোধ করুন` → `initiate('dokandar','annual')`); `free plan cannot be paid for` (select vendor_free → pay button disabled); `shows the error when payment cannot start` (initiate rejects with `{ response: { data: { message: 'X' } } }` → `X` visible, button enabled again).
- [ ] **Step 2: Run** `src/payment src/plan src/config` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Leave uncommitted.**

---

### Task 4: Payment result page

**Files:**
- Create: `business-frontend/src/payment/PaymentResultPage.js`
- Modify: `business-frontend/src/pages/inventory/InventoryDashboard.js` (route `/payment/result` in the dashboard branch)
- Test: `business-frontend/src/payment/__tests__/PaymentResultPage.test.js`

**Interfaces:**
- Consumes: `paymentService.status`, `usePlan().refresh`, `usePlans`, `UPGRADE_PATH`.
- Produces: `<PaymentResultPage payment={paymentService} pollMs={2000} maxPolls={5} />`. Reads `tran_id`, `outcome`. States: no `tran_id` or status call 404 → `পেমেন্ট পাওয়া যায়নি`; `paid` → `আপনার প্ল্যান চালু হয়েছে` + plan name + `ড্যাশবোর্ডে যান` (→ `/business/dashboard`), calls `refresh()` once; `failed`, or `pending` with an `outcome` → `পেমেন্ট সম্পন্ন হয়নি` + `আবার চেষ্টা করুন` (→ `${UPGRADE_PATH}?plan=<planCode>`); `pending` without outcome → re-check every `pollMs` up to `maxPolls`, showing `পেমেন্ট যাচাই হচ্ছে…`; after that an `আবার দেখুন` button restarts the checks.

- [ ] **Step 1: Failing tests** (render via `renderWithPlan` with `path` set; `pollMs={0}`):
  - `paid: shows success and reloads the plan` — status `paid` → text visible; the PlanProvider's `fetchEntitlements` called twice (initial + refresh).
  - `cancelled: shows failure and retry goes to the upgrade page with the plan` — `outcome=cancel`, status `pending` → click retry → `UPGRADE ?plan=dokandar`.
  - `pending: checks again until paid` — status resolves `pending`, `pending`, `paid` → success text; `status` called 3 times.
  - `pending too long: offers to check again` — always `pending`, `maxPolls={2}` → `আবার দেখুন` visible.
  - `no tran_id or someone else's payment: not found` — no query → not-found text, `status` not called; status rejects with `{ response: { status: 404 } }` → not-found text.
- [ ] **Step 2: Run** `src/payment` — FAIL.
- [ ] **Step 3: Implement** page and add `<Route path="/payment/result" element={<PaymentResultPage />} />` next to `/upgrade`.
- [ ] **Step 4: Run** `src/payment src/plan` — PASS.
- [ ] **Step 5: Leave uncommitted.**

---

### Task 5: Full suites and build

- [ ] Backend `npx jest --ci` — all passing. Frontend `$env:CI='true'; npx react-scripts test --watchAll=false src/config src/contexts src/plan src/payment src/returns src/variants src/warranty src/pos src/onboarding src/auth src/pages src/services src/components` — all passing. `npx react-scripts build` (BUILD_PATH in scratchpad) — compiles; no new warnings from touched files.

### Task 6: Local DB + sandbox payment check, handoff

- [ ] **Ask the owner** before applying migration 007 locally (`npm run db:migrate` in `business-backend`). Record row count of `core.subscription_payment_intents` before.
- [ ] With the owner's OK and both servers running, log in as the free vendor (`test-account-2.local.json`), upgrade page → Dokandar, yearly → pay in the SSLCommerz sandbox (sandbox test card from SSLCommerz's published test details, entered by the owner if the gateway page asks for card data) → result page shows success → locks gone, entitlements `planCode: dokandar`, `subscription_end_date` one year out. Also cancel once → failure page.
- [ ] Update `docs/HANDOFF.md` (§3 migration 007, §5 done, §6 next) and test counts. Leave uncommitted.

# Vendor onboarding fix — design

**Goal:** a new vendor can sign up in the ERP, verify, sign in, set up their business on one screen, and land on a working dashboard. Today every step after verification is broken (found in the 2026-11-20 browser check, HANDOFF §6).

## Owner decisions (2026-11-20)
- **Tenant is created at business setup**, not at sign-up. One setup submit creates tenant + business + main warehouse + modules.
- **Keep `/business/setup`** (the newer page, locations from the auth server). `/business/dashboard/setup` redirects to it; the old `BusinessSetupForm` is no longer routed.
- **Modules:** a new tenant gets **all active modules** for now. Later, modules shown on the dashboard follow the subscription plan (separate step).
- **Plan:** new tenants start on **`vendor_free`** (Grameen Vendor: marketplace only, 100 products — POS/inventory/warranty stay locked until upgrade). The plan picked at sign-up is **saved as the requested plan** so an upgrade can be offered; paid plans only activate after payment.

## Approaches considered
1. **One onboarding endpoint (chosen):** `POST /api/v1/onboarding/business` does everything in one DB transaction. A half-finished setup (tenant without business, business without warehouse) can't happen; safe to retry.
2. Page calls existing endpoints in sequence (`POST /tenant`, `/admin/businesses`, `/inventory/warehouses`, `/tenant/modules` ×13): no new backend code, but 16 calls, partial failures leave broken accounts, and three of those endpoints need fixes anyway.
3. Create tenant at login automatically: rejected by owner decision (tenant at setup).

## The design
**Sign-up (backend `AuthService.register`):** call GiLab `POST /api/v1/registration` with `roleName: grameen_bazaar_vendor` and `companyId: GRAMEEN_BAZAAR_ID` (today it calls `/oauth/register`, which only makes a `customer`). Response shape is the same; GiLab sends the email/phone codes as before, so `/verify` keeps working.

**Login (`Login.js`):** a vendor/tenant with **no tenant** goes to `/business/setup` (today: dashboard with nothing working). With a tenant, the existing business check stays (`rememberBusiness`).

**`POST /api/v1/onboarding/business`** (roles: `grameen_bazaar_vendor`, `grameen_business_tenant`; caller = owner from token, company from `GRAMEEN_BAZAAR_ID`), body = what the setup page already collects (business type, Bangla + English name, phone, email, address, optional location ids, postal code, TIN, trade licence, opening/closing time, marketplace/website switches) + `requested_plan_code` (optional, must be an active plan code). In one transaction:
1. Make sure the user is in `core.user_cache` (FK of `tenants.user_id`); upsert from the token profile if missing.
2. Tenant: reuse the caller's tenant if it exists, else insert one (`plan_code = 'vendor_free'`, `requested_plan_code`, `subscription_start_date = today (Dhaka)`, phone/email).
3. Business: if the tenant already has a business, return it unchanged (idempotent retry); else insert it (primary, `business_name_en`, code generated if absent).
4. Main warehouse for that business (`WH-001`, type `shop`, primary) if the tenant has none.
5. Enable every active module in `core.tenant_modules` (skip ones already there).
Returns `{ tenant_uuid, business_uuid, business_type_uuid, warehouse_uuid, plan_code }`; 201 on create, 200 when it already existed. 400 for bad input, generic 500 (no DB text).

**Migration 006:** `core.tenants.requested_plan_code VARCHAR(50) NULL` (additive, idempotent). Needs the owner's OK to apply locally.

**Setup page (`BusinessSetupBlankPage`):** load all business types (`?limit=0`), submit step 1 to the onboarding endpoint, store `tenant_uuid`, `business_uuid`, `business_type_uuid`, `hasBusiness` from the response; location fields stay optional (the local auth server has no location data). Steps 2–3 keep their current behaviour; finishing goes to the dashboard. The requested plan comes from `localStorage.selectedPlan` (set on the sign-up page).

**Smaller fixes found in the same check:**
- `POST /inventory/warehouses`: when no `business_uuid` is sent, use the tenant's primary business; route accepts `business_uuid`.
- Stock adjustments: model accepts `warehouse_uuid` (route name) as well as `warehouseUuid`; **apply** goes through `StockLedger.applyDelta` with the warehouse's `business_uuid` (today it writes `inventory.stock` directly without `business_uuid`, which fails — and bypasses the ledger rule).
- Route guard: re-check `hasBusiness` on navigation so the first page after login doesn't show the setup form until a reload.

## Not in this change
- Plan-based module visibility on the dashboard (owner: later).
- Business-type module sets.
- Paying for the requested plan (payment flow exists for upgrades; wiring "requested plan → checkout" is a follow-up).
- Location data on the local auth server.

## Tests (test-first, DB mocked)
Onboarding service: new tenant path; existing tenant reuse; existing business → 200 same ids; bad business type / plan code → 400; user_cache upsert when missing; all inserts inside one transaction, rollback on failure; only real columns (schema-parsed like `businessesModel.test.js`). Route: role guard, 201/200. Register: posts to `/api/v1/registration` with vendor role + company. Login: no tenant → setup. Warehouse default business; adjustment apply via ledger. Frontend: setup page loads all types and posts to the new endpoint; old route redirects.
Then a real-schema rolled-back check of the onboarding SQL and a browser run: new sign-up → verify → login → setup → dashboard.

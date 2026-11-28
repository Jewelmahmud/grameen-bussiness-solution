# S0 Audit Report (backend security, tenancy, auth, payments)

Scope: static code review of `business-backend/src` (routes, controllers, middleware, `utils/tenantContext.js`, `paymentController.js`) and `schemas/sql/schema.sql`. Nothing was run against a live database; each finding says what to verify. Severity: **Critical** = fix before any real customer data, **High** = fix in S1, **Medium** = schedule.

## Critical

> **Status: C-1, C-2, C-3 fixed test-first** (`business-backend/tests/auth-forgery.test.js`, `catalog-tenant-isolation.test.js`, `catalog-ownership.test.js`).
> **S1 update: H-1, H-2, H-3, H-4 fixed test-first** (151 backend tests pass):
> - H-1: GiLab tokens verified locally when `AUTH_JWT_SECRET` is set (`src/auth/tokenVerifier.js`); otherwise `/oauth/me` answers are cached 60 s. `loadProfile` fetches company assignments only where needed (business setup).
> - H-2: one role module (`src/auth/roles.js`) used by TenantContext, requireRoles and the tenant, tenant-module and tenant-settings routes.
> - H-3: payment intents (`schemas/migrations/001_subscription_payment_intents.sql`); initiate needs login and charges the plan's DB price; IPN must match the intent's tran_id, amount and currency and is applied once; `/success` shows only the caller's own payment.
> - H-4: `/users` and `/auth/users` are platform-admin only.
> - New: incremental migration runner (`src/database/migrations.js`, run by `npm run db:migrate`).
> - H-5 fixed: default deny (`middleware/requireAuthUnlessPublic.js`, allow-list `routes/publicRoutes.js`, test walks all 262 routes); `/db/info` and `/auth/config` admin-only; public seller product list shows live listings only.
> - New critical found and fixed: `POST /subscription/upgrade` let any owner switch to a paid plan without paying; paid plans now only via payment (402 PAYMENT_REQUIRED).
> - Plans/entitlements (ADR-006): migration 003, `core.tenants.plan_code`, `GET /plans`, `GET /me/entitlements`, feature gates on module routers, product limit on create. Tenants without `plan_code` keep full access (legacy) until assigned.
> - Still open: M-1..M-7. Also found: `BusinessModel.updateSubscriptionPlan` accepts `mid_size_business`, which is not in the `core.subscription_plan` enum (fixed by the plans/entitlements work); `/db/info` and `GET /tenant/settings` are public and need review under H-5.

### C-1 Catalog routes trust a client-supplied tenant and need no login
`routes/catalogRoutes.js` has no `requireAuth`; products, categories, brands and units take `tenant_uuid` from the query or body, and `productController` reads it directly (it never calls `TenantContext.resolve`). `attachUserFromToken` lets anonymous requests through.
- **Impact:** anyone who knows or guesses a `tenant_uuid` can list, create, edit or delete another tenant's products. Product data is the core of the future marketplace, so this is also a data-theft and vandalism path.
- **Fix:** require auth on the router and derive the tenant with `TenantContext.resolve`; ignore `tenant_uuid` for non-admins. Add the cross-tenant test (T-1 below).
- **Verify:** `curl` the product list with no token and a valid tenant UUID against staging.

### C-2 Identity can be forged through `req.body.user`
`AuthMiddleware.getUserFromRequest` accepts `req.body.user` when there is no token, and several controllers use `req.user || req.body.user` (business, tenant, tenantModule). `requireAuth` then passes.
- **Impact:** a caller can send `{ "user": { "id": "...", "roles": [{"name":"super_admin"}] } }` and act as an admin on any route that relies on `requireAuth`/`requireRoles`.
- **Fix:** delete the body fallback everywhere; identity comes only from a verified token.

### C-3 Unverified token accepted outside production, with `super_admin` default
In non-production, a token that cannot be checked is decoded **without verification** and gets `super_admin` when it has no role.
- **Impact:** staging counts as non-production in most setups (`NODE_ENV` is `development` locally and the staging auth server is wired in). A forged token gives full admin on staging, which holds real-looking data.
- **Fix:** remove the unverified decode. For offline dev use a local test auth server or a signed dev token.

## High

### H-1 Token check is one `/oauth/me` call per request from one IP
Every API request calls GiLab `/oauth/me`. GiLab limits 100 requests per 15 minutes per IP and the backend is one IP.
- **Impact:** a few dozen active users will exhaust the limit and everyone gets 429/401.
- **Fix:** local JWKS verification plus a short role cache (see `gilab-auth-integration.md` §5).

### H-2 Role names do not match GiLab's
`TenantContext` uses `grameen_bazaar_tenant` and `grameen_bazaar_vendor` for write access and does not know `grameen_business_tenant` or `grameen_bazaar_branch_admin`.
- **Impact:** a real ERP subscriber with only `grameen_business_tenant` is rejected on writes; the free vendor vs paid owner distinction cannot be enforced.
- **Fix:** central role config, map to capabilities (read, write, admin, vendor-only), add tests per role.

### H-3 Payment IPN trusts form fields for tenant and plan
`handleIPN` calls the payment gateway's validation, then takes the tenant from `value_a` and the plan from `value_b` of the unauthenticated request body, and updates the plan.
- **Impact:** an attacker could pay for the cheapest plan and send `value_b` of the most expensive, or point `value_a` at another tenant.
- **Fix:** store a pending payment record at `initiate` (tran_id, tenant, plan, expected amount) and, on IPN, load it by `tran_id`, compare the **validated amount, currency and status** with it, make processing idempotent (already-paid check), and ignore `value_a/b`.

### H-4 `GET /api/v1/users` is public
`routes/index.js` exposes the auth server user list before `attachUserFromToken`; the controller only forwards a bearer token if present.
- **Impact:** possible user enumeration depending on GiLab's own checks.
- **Fix:** require auth and an admin role, or remove.

### H-5 Several public endpoints write data
`routes/businessRoutes.js` (`POST /setup`, `PUT /setup`), `businessesRoutes`, `locationRoutes`, `masterUnitRoutes` and the marketplace reads have no router-level auth. Some controllers check roles internally, some use `req.user || req.body.user`.
- **Fix:** default-deny: require auth at the router level, mark public routes explicitly in an allow-list file, and add a test that fails when a new route is public without being listed.

### H-6 No CI and almost no tests
Four backend smoke tests (health, api-info, not-found, security). Nothing covers tenancy, sales, stock or accounting.
- **Fix:** CI (added in this sprint, see below) and the isolation suite in S1.

## Medium

- **M-1 Schema ties one user to one tenant** (`core.tenants.user_id UNIQUE`) and uses a plan enum with limits stored per tenant; both block the free vendor plan and plan entitlements (ADR-001, ADR-006).
- **M-2 `attachCompanyId` middleware** injects `company_id` into bodies when an env flag is set; confirm it cannot override a client's choice for non-admins.
- **M-3 Admin fallback to `GRAMEEN_BAZAAR_ID` tenant** when an admin has no tenant: acts on the first tenant of that company without an explicit choice. Require an explicit tenant for admins.
- **M-4 Error messages and logging:** controllers log tokens/user shapes in dev; make sure production never logs tokens.
- **M-5 Auth `getProfile` fallback to JWT secret** assumes an HS256 shared secret; GiLab exposes JWKS, so use asymmetric verification and drop the shared secret.
- **M-6 Migration and schema drift:** last commit message says schema and models were realigned; confirm with a clean database in CI.
- **M-7 Route inventory** (see below) shows 36 route files; stub detection needs a live run.

## Tenant isolation test plan (T-1, to implement in S1 using this list)
Create tenants A and B with products, customers, sales, stock, accounting entries. For every route in `routes/*.js` that reads or writes tenant-owned data, assert as a tenant-A user:
1. Reading B's records by id returns 404/403.
2. Listing with `tenant_uuid=B` returns only A's data or 403.
3. Creating or updating with `tenant_uuid=B` in body writes to A or is rejected.
4. No token and a forged `req.body.user` are rejected.
Run it in CI so new routes must pass.

## Route-level inventory (static)
Controllers that call `TenantContext.resolve` (good): accounting (31 call sites), sale (13), hr (17), inventory (12), purchasing (12), notification (8), logistics (7), customer (6), report (5), variant (5), halkhata (2).
Controllers that do **not** and take tenant from the client or have none: **product** (catalog) , business, businesses, location, masterUnit, subscriptionPlan, tenant, tenantModule, tenantSettings, payment, marketplace*. Each needs a decision: reference data (public read-only), platform admin only, or tenant-scoped (must use `TenantContext`).

## What is working well
- A central `TenantContext` already resolves the tenant on the server for most business modules and limits explicit tenant choice to admins.
- Input sanitising and per-route validation exist (`InputValidation`).
- Payment gateway validation is called before updating a subscription (H-3 only needs the matching step).
- POS sync endpoints already exist (`/pos/sync/offline-sales`, `/pos/sync/inventory`), to be hardened in S5.

## Open items we could not verify statically
- Whether `schema.sql` creates the exact objects the models query (needs a clean-DB run in CI, task C1).
- Real behaviour of idempotency on `/pos/sync/offline-sales` (task C5 needs a live test).
- Whether GiLab access tokens contain roles and company claims (ask the auth team).

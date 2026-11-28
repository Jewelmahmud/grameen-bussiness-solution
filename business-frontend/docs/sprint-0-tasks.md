# Sprint 0: Foundation and Audit (2 weeks)

**Goal:** lock the architecture decisions the marketplace, POS and plans depend on, and get a safe build pipeline, before Sprint 1 starts finishing the ERP.
**Exit:** 8 ADRs approved, CI green on every PR, API spec published, tenant isolation verified, Sprint 1 backlog groomed.

## Progress (updated)

| Task | Status | Where |
|---|---|---|
| C0 GiLab Auth study | Done (questions for auth team open) | `gilab-auth-integration.md` |
| C3, C4, C6 audit (static) | Done, found 3 critical and 6 high issues | `s0-audit-report.md` |
| D1-D8 ADRs (+ADR-009) | Drafted, need review/acceptance | `adr/decisions.md` |
| B1-B3 CI | Added `.github/workflows/ci.yml` (backend tests pass locally; frontend and POS jobs not yet run) | repo root |
| A1 uncommitted changes, A2-A4, B4-B5, C1, C2, C5, C7, E, F, G, H | Not started | |

## What the code audit already found

These shape the tasks below.

1. **Marketplace schema is a catalog only.** `marketplace.*` has categories, brands, aliases and mappings. There are no vendor, listing, order or payout tables.
2. **One tenant per user.** `core.tenants.user_id` is `UNIQUE` and `subscription_plan` is a Postgres enum defaulting to `'marketplace'`. A marketplace-only vendor and an ERP subscriber are not yet modelled as separate things.
3. **Plans exist twice.** An enum on `core.tenants`, a `core.subscription_plans` table, and `src/config/plans.js` in the frontend (Free, Dokandar, Byabshayi, Enterprise) are not the same data. Limits (`max_users`, `max_products`, `max_businesses`, `max_warehouses`) live on the tenant row.
4. **No CI.** There is no `.github` folder. Backend tests are 4 smoke files (health, api-info, not-found, security); no tests for sales, stock or accounting.
5. **Docs gap.** Only a Postman collection exists; no OpenAPI spec.
6. **Tenant scoping** is by `tenant_uuid` / `tenant_id` (161 mentions in the schema) and handled per controller plus `companyContextMiddleware.js`; it is not proven to be enforced uniformly.
7. **Uncommitted work.** `git status` shows many modified frontend pages, `authService.js` in the backend, and new files (`ErpApiService.js`, `plans.js`, `components/auth/`). These must be reviewed and committed before branching for Sprint 1.

## Task list

Size: S = under half a day, M = 1-2 days, L = 3+ days. Owner roles: BE backend, FE frontend, POS desktop, PM product/lead.

### A. Repo hygiene (start here)
- [ ] **A1 (S, FE/BE)** Review the uncommitted changes, split into logical commits on a branch, open a PR, merge. Clean `main`.
- [ ] **A2 (S)** Add `.gitignore` check for `node_modules`, `build`, `.env`, dump files; confirm `dokan_db.dump` in the backend folder is not holding sensitive data and decide whether it belongs in git.
- [ ] **A3 (S)** Branch strategy and PR template (main, feature branches, required review).
- [ ] **A4 (S)** `env.example` for backend and frontend complete and accurate; document that backend currently points to the STAGING auth server.

### B. Build pipeline
- [ ] **B1 (M, BE)** GitHub Actions: backend install, lint, jest on every PR (Postgres service container; use `schemas/sql/schema.sql` + `seed.js`).
- [ ] **B2 (S, FE)** Frontend workflow: install, build (`CI=true` turns warnings into errors, so decide on that), run tests.
- [ ] **B3 (M, POS)** Windows runner workflow: `dotnet build` and unit tests for `business-pos`; produce an installer artifact via `create-installer.ps1` on tags.
- [ ] **B4 (S)** Branch protection: require passing checks.
- [ ] **B5 (M)** Environments: dev, staging, prod config; secrets in the platform's secret store, not files; staging deploy on merge (`deploy-staging.ps1` exists, wrap it in CI).

### C. Database and backend audit
- [ ] **C1 (M, BE)** Run `schema.sql` clean in CI, then run `migrate.js` and `seed.js`; verify they agree (the last commit "align schema.sql and models" suggests they drifted). Write a migration approach for ongoing changes (a numbered migrations folder, not edits to `schema.sql`).
- [ ] **C2 (L, BE)** Route-to-model-to-table matrix: for each of the 36 route files confirm controller, model and tables exist; list dead or half-built endpoints. Output: a table in `docs/api-audit.md` with status per route (working, partial, stub).
- [ ] **C3 (L, BE)** **Tenant isolation audit:** list every query on a tenant-owned table and confirm it filters by tenant. Add a test that creates two tenants and checks that tenant A cannot read or write tenant B's products, sales, customers and stock. Fix leaks found.
- [ ] **C4 (M, BE)** Auth review: how `authMiddleware` and `companyContextMiddleware` resolve user, company and tenant; token expiry and refresh; the role model. Document it, since POS and mobile will reuse it.
- [ ] **C5 (M, BE)** Review `/pos/sync/offline-sales` and `/pos/sync/inventory`: are uploads idempotent, how are duplicates and stock conflicts handled? List the gaps for Phase 2.
- [ ] **C6 (M, BE)** Payment flow review (`paymentService`, IPN, success/fail): signature verification, replay protection, how subscription status updates after payment.
- [ ] **C7 (S, BE)** Add missing indexes check and a query review for the heavy report endpoints.

### C0. GiLab Auth Server study (new, do first)
- [ ] **C0 (M, BE+FE)** Document the GiLab Auth API in `docs/gilab-auth-integration.md`: login/register flows, token format and refresh, roles and company/tenant claims, buyer (shopper) accounts, webhooks or introspection, staging vs production, rate limits. List gaps to raise with the auth team.

### D. Architecture decisions (ADRs, one page each)
> Updated: Grameen Vendor is a free plan of the ERP (one backend, one tenant model); Bazaar is separate storefronts over a marketplace module; upgrading a vendor changes the plan with no data migration. See `implementation-plan.md`.
Run one 90-minute decision workshop, then write each up.
- [ ] **D1 (M, PM+BE)** ADR-1 **Identity and tenant types.** Replace the "one tenant per user, enum plan" model with tenant type (`erp_subscriber`, `marketplace_vendor`), allow upgrade, decide whether a user may own several tenants. Decide how the external auth server maps to it.
- [ ] **D2 (M)** ADR-2 **Listing layer.** Tables for listing, status lifecycle (draft, pending, live, rejected, paused), price override, stock mode, per-tenant `marketplace_enabled`; how marketplace-only vendors create products in the same tables.
- [ ] **D3 (M)** ADR-3 **Order and channel model.** Order contract between Bazaar and ERP; `channel` on sales; vendor order splitting for multi-vendor carts.
- [ ] **D4 (M)** ADR-4 **Stock reservation and ledger** shared by POS, ERP and marketplace.
- [ ] **D5 (M)** ADR-5 **Money flow.** Who collects money, commission rules, vendor wallet, payout schedule, double-entry ledger, refunds. Needs your answers to the open business questions.
- [ ] **D6 (M)** ADR-6 **Plans as entitlements.** One `plan` + `plan_feature` + limits structure; remove the enum; add trial, grace, usage; frontend reads it from the API and `plans.js` goes away.
- [ ] **D7 (M, POS)** ADR-7 **Offline-first sync contract.** Client UUIDs, delta pull with version/timestamp cursors, conflict rules, sync status UX, offline licence grace period.
- [ ] **D8 (S)** ADR-8 **Service boundaries.** Is GrameenBazaar its own backend with an API/read model, or a module in the same codebase? (Recommended: separate app and deploy, shared auth, public listing API.)
- [ ] **D9 (S)** Decide stacks for Bazaar storefront (e.g. Next.js for SEO) and confirm Flutter for mobile.

### E. API contract and docs
- [ ] **E1 (L, BE)** Generate an OpenAPI 3 spec from routes and validation schemas; publish with Swagger UI at `/api/docs` in dev and staging. Update the Postman collection from it.
- [ ] **E2 (S)** Agree on conventions once: error shape, pagination, filtering, IDs (UUID vs numeric ids), money as integer paisa or decimal, timestamps in UTC. Write them in `docs/api-conventions.md`.
- [ ] **E3 (S, FE)** Make `ErpApiService.js` the single client: confirm base URL, token handling and error handling; list endpoints still using `ApiService.js` or mocks.

### F. Frontend inventory
- [ ] **F1 (S, FE)** Mock-data census: for each page in `pages/inventory`, mark wired, partial, or mock, using the memory list (POS checkout, Variations, Warranty, Returns, Accounting, Halkhata, Analytics, Analysis, home chart are open). This becomes the Sprint 1 backlog.
- [ ] **F2 (S, FE)** Decide the shared UI states (loading, empty, error) and extract components so Sprint 1 pages do not each reinvent them.
- [ ] **F3 (S, FE)** Confirm the landing page keeps reading from `plans.js` until ADR-6 ships; add a TODO ticket to switch.

### G. POS desktop inventory
- [ ] **G1 (M, POS)** Run the POS against staging: log in, sync products, make a sale online, make a sale offline, reconnect, and see it in the ERP. Record every failure.
- [ ] **G2 (S, POS)** Check what is real vs demo (`DemoDataService`), what `Services/ApiService.cs` calls, and which endpoints it expects but the backend lacks.
- [ ] **G3 (S, POS)** Hardware test list for the counter kit (2 printers, 2 scanners, 1 drawer) and a result table template.
- [ ] **G4 (S, POS)** Read `business-pos/plan/instructions.md` and reconcile it with the roadmap.

### H. Product planning
- [ ] **H1 (M, PM)** Answer the open business questions (commission model, who collects money, logistics, free-vendor UI, pilot city).
- [ ] **H2 (S, PM)** Define the 5-10 pilot shops and the business types to support first.
- [ ] **H3 (M, PM)** Write Sprint 1-2 backlog from F1 and C2 results with estimates; set the Definition of Done (tests, docs, review, no mock data).
- [ ] **H4 (S, PM)** Legal check list: NBR VAT receipts, e-commerce rules, vendor KYC, privacy policy and terms for subscribers and vendors.

## Suggested order

| Days | Work |
|---|---|
| 1-2 | A1-A4, B1, kickoff of audits C1-C3, F1, G1 |
| 3-4 | B2-B5, C4-C7, D workshop (needs H1 answers) |
| 5-8 | ADR writing D1-D9, E1-E3, G2-G4 |
| 9-10 | Fix critical audit findings (especially C3), H3 backlog, Sprint 0 review and demo |

## Definition of done for Sprint 0
- All 8 ADRs reviewed and marked accepted or deferred with a reason.
- `main` is clean, protected, and CI is green for backend, frontend and POS.
- The tenant-isolation test passes with two tenants.
- `docs/api-audit.md`, an OpenAPI spec and `docs/api-conventions.md` are in the repo.
- POS-to-ERP offline round trip has been run once on staging with a written result.
- Sprint 1 backlog is estimated and ordered.

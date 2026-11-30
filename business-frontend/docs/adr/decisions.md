# Architecture Decision Records (S0)

Status: **Proposed**, ready for review at the S0 workshop. Business answers already given: commission is **per product**; vendors choose their **payout schedule** (weekly, every 15 days, monthly); free plan = **100 products, no POS or ERP features**; vendor KYC = **National ID, business licence and other required information**; launch scope = **all of Bangladesh**.

---

## ADR-001 Identity and tenancy
**Context.** GiLab Auth is the single SSO. Roles: `customer`, `grameen_bazaar_vendor`, `grameen_business_tenant`, `grameen_bazaar_branch_admin`, `grameen_bazaar_support`, `grameen_bazaar_admin`, `admin`, `super_admin`. Today `core.tenants.user_id` is unique and the plan is an enum.
**Decision.**
- A **tenant** is a seller or business account. Its owner is a GiLab user; `company_id` and `user_id` stay as links. Drop the unique constraint on `user_id` only if a user needs more than one business; otherwise keep one tenant per owner and add **staff memberships** (`tenant_member`: tenant, GiLab user id, role).
- Shoppers are **not** tenants (GiLab `customer` + a buyer profile in the marketplace module).
- Free vendor = tenant on plan `vendor_free`, GiLab role `grameen_bazaar_vendor`. Paid subscriber = same tenant, plan upgraded, GiLab role `grameen_business_tenant` added. **Role says who; plan says what is allowed.**
- Branch/staff roles from GiLab map to tenant memberships (open question 8 in the auth integration doc).
**Consequences.** No data move on upgrade. Needs a server-to-server role grant in GiLab. Tenant isolation must be tested for free vendors too.

## ADR-002 Listing layer
**Decision.** The ERP `catalog.products` row is the only product record. Add per product: `marketplace_status` (`draft`, `pending_review`, `live`, `paused`, `rejected`), `marketplace_price` (optional override), `marketplace_stock_mode` (`all`, `fixed`, `buffer`), `marketplace_stock_buffer`, `commission_rate` (inherited from category, overridable by admin). A tenant switch `marketplace_enabled` is the one-click "Sell on Grameen Bazaar". Free vendors create products through a simple form that writes the same table. Product ids never change, so reviews and orders stay valid across upgrades.
**Consequences.** Upgrade = plan change. Review and moderation work on this table. The vendor cap (100) is enforced by plan limits (ADR-006).

## ADR-003 Orders and channels
**Decision.** One order and one sale record per vendor order, stored in the ERP sales schema with `channel` in (`store`, `pos`, `website`, `grameenbazaar`). The marketplace module owns the **checkout** (buyer, cart, payment, split into vendor orders) and writes each vendor order into the sales tables. The owner sees all channels in ERP reports.
**Consequences.** Needs a `channel` column and a `marketplace_order_id` link; a buyer-facing order view in the marketplace module reads these tables, never a copy.

## ADR-004 Stock reservation and ledger
**Decision.** Every stock change is a row in a **stock ledger** (movement type, quantity, reference). Marketplace checkout creates a **reservation** (expires after a configurable time, default 15 minutes; COD orders hold until confirmed) that reduces *available* stock; delivery/fulfilment turns it into a sale movement. POS sales are immediate movements. Available = on hand − reservations − buffer.
**Consequences.** Prevents overselling across POS, web and Bazaar. Needs idempotent movement writes (reference ids).

## ADR-005 Money flow, commission and payouts
**Decision.**
- Bazaar collects the shopper's payment (bKash, Nagad, cards, COD handled as a cash-collection record).
- **Commission is per product**: `commission_rate` on the product, defaulting from its category, set by platform admin; the order line stores the rate used at time of sale.
- A **double-entry ledger** records: shopper payment, platform commission, payment-gateway fee, courier fee/COD, vendor payable, payout, refund. No mutable balances.
- **Payout schedule is the vendor's choice** (weekly, every 15 days, or monthly) via a setting on the tenant; payouts run on that cadence for delivered orders past the return window. New vendors may have a hold period until verified.
- Payout methods: bank account or mobile wallet verified at KYC.
**Consequences.** Needs accounting design review (VAT/tax handling on commission), reconciliation reports, and admin tools to adjust.

## ADR-006 Plans as entitlements
**Decision.** Replace the plan enum and per-tenant limit columns with:
`plan` (id, code, price, period), `plan_feature` (feature code, enabled), `plan_limit` (limit code, value). Seed: `vendor_free` (100 products, 1 user, 1 location, marketplace selling only; **no POS, accounting, HR, purchasing, website**), `dokandar`, `byabshayi`, `enterprise` (numbers from the landing page). The backend middleware enforces limits and features; `GET /plans` and `GET /me/entitlements` feed the frontend (landing page, menu, upgrade prompts). `src/config/plans.js` is removed once this ships.
**Consequences.** Everything gated (POS licence, module toggles, SMS quota) reads one place.

## ADR-007 Offline-first POS sync
**Decision.** Terminals have a device id registered to a tenant location. Sales are created offline with a client-generated UUID and a per-terminal receipt sequence; upload is idempotent (same UUID = same sale). Pull is delta-based with a server cursor for products, prices, customers and stock snapshots. Server stock is authoritative; if an offline sale oversells, it is accepted and flagged for review. The cashier session survives offline up to a configurable grace period; entitlement (plan, terminal count) is cached with an expiry.
**Consequences.** Same contract is reused by the mobile POS.

## ADR-008 Service boundaries and deployment
**Decision.** One codebase for the backend, organised as modules: **core/ERP** (tenants, catalog, inventory, sales, purchasing, accounting, HR, reports) and **marketplace** (buyer profiles, carts, checkout, commission, payouts, reviews, moderation). The marketplace API is deployed **separately** from the ERP API (own process, scaling and rate limits) so shopper traffic cannot affect POS. Bazaar web and mobile are separate frontends. A **search index** (Meilisearch or OpenSearch) is fed from ERP product events through an outbox table; checkout re-reads price and stock live. Authentication is verified locally via GiLab JWKS in both deployments.
**Consequences.** Cheap to start (same database, separate deployments), easy to split further later.

## ADR-009 (new) Default-deny API and tenant resolution
**Decision.** Every route requires authentication unless it is listed in a `publicRoutes` allow-list. The tenant is **always** derived from the authenticated user or membership; `tenant_uuid` in a request is honoured only for platform admins. A CI test fails if a route is public without being listed, and the two-tenant isolation suite runs on every PR.
**Consequences.** Fixes audit findings C-1, C-2, H-5.

---

# Industry platform ADRs (2026-11-21, owner-approved direction; detail in `../industry-platform-plan.md`)

## ADR-010 Core plus capability packs (modular monolith for every industry)
**Context.** The owner wants one ERP for every Bangladeshi industry, with each business seeing only what its industry needs. Industries and packs are defined in `../../../bangladesh_erp_industry_taxonomy.json` (source of truth).
**Decision.**
- One backend and one ERP frontend. The **universal core** (taxonomy `universal_erp_core`) serves every business. **Capability packs** (taxonomy `capability_packs`) add tables in their own schema, routes, screens, feature keys, stock movement types, posting rules and menu entries.
- **Packs depend on the core; the core never imports a pack.** No `if (industry === ...)` / `if (pack === ...)` in core code. Packs register through registries: features (`src/plans/entitlements.js`), modules (one shared list for `src/modules/moduleCodes.js` and frontend `src/config/modules.js`), stock movement types (`src/inventory/stockLedger.js`), posting rules (`src/finance/postingRules.js`), menu.
- A sub-industry lists default packs; a business type may add more; a pack that is not built shows as "coming soon".
- Each pack: own migrations, own test folder, frontend screens lazy-loaded. One pack at a time.
- The marketplace stays a separate deployment (ADR-008); packs stay in the ERP deployment.
**Consequences.** New industries are data plus packs, not forks. Risk: a pack's posting rule runs inside the core's transaction (accounting slice 2), so pack rules need isolated tests. Supersedes the regex profiles in `src/modules/businessProfiles.js` (Phase 3).

## ADR-011 Industry per business, books per business, branches under a business
**Decision.**
- A **tenant** = one owner account (one login). A tenant owns one or more **businesses**; **each business has one business type → one sub-industry** and its own features, dashboard, books (chart, journal, ledger, cash book, reports), customer links (dues, credit limit), suppliers, purchase orders, expenses and employees. The owner gets a combined read-only view.
- A business has **branches** (`business.branches`, main branch for each existing business). Branches share everything of their business; a business in another industry is a separate business, never a branch.
- Every business-owned row carries `tenant_uuid` and `business_uuid`; queries filter by both; the active business comes from `X-Business-Id`, checked against the tenant (and member scope). Document numbers are counted per business. A two-business isolation suite runs next to the two-tenant suite (ADR-009).
- The plan **tier** (price, limits) stays on the tenant.
**Consequences.** Migration adds `business_uuid` to finance, customer-link, purchasing and HR tables (backfilled with the primary business). Accounting built in S3 moves from per-tenant to per-business books. Amends ADR-001 (tenant ≠ business).

## ADR-012 Staff roles are local; GiLab keeps identity
**Decision.**
- GiLab `grameen_business_tenant` = the owner. Manager, accountant, cashier and staff are **local roles** in `core.tenant_members` (tenant, user, role, business/branch/warehouse scope, status). GiLab roles `grameen_business_owner/manager/cashier/accountant/staff` are not used.
- GiLab holds name, phone, password, login and OTP. Our backend holds membership, role, scope and staff details.
- Adding staff: lookup by mobile through GiLab's trusted-app API (`POST /api/v1/apps/users/lookup`); found → grant `saas_user` (`POST /api/v1/apps/users/:id/roles`) + member row; not found → register a `saas_user` (`POST /api/v1/registration`) + member row. Grameen Business must be on GiLab's trusted application list; the client secret lives only in the backend.
- `requirePermission(module, action)` next to `requireFeature`; role permission matrix in the plan (Phase 2).
**Consequences.** Replaces the ADR-001 note "branch/staff roles from GiLab map to memberships": staff roles never come from GiLab. A person may work for several tenants (one membership each).

## ADR-013 Entitlements = core + packs, limited by the tier
**Decision.** Effective features of a business = universal core features + its sub-industry's default packs + its business type's extra packs, limited to what the tenant's tier includes. Today's plans (`vendor_free`, `dokandar`, `byabshayi`, `enterprise`) become the size tiers (codes unchanged); an optional price per tier and pack exists. Legacy tenants (no `plan_code`) keep full access; existing businesses keep exactly the features they have today (tested). Sub-industries with status `future` are hidden at sign-up.
**Consequences.** Extends ADR-006. `/me/entitlements` becomes per business.

**Amendment 2026-11-30 (owner: the product is not launched and has no real customers, so nothing legacy is kept).** Replaces "Legacy tenants (no `plan_code`) keep full access; existing businesses keep exactly the features they have today".
- A tenant with no `plan_code` is on the free plan (`vendor_free`). Only platform admins have unrestricted entitlements.
- Every business is filtered by its type, in menu and API. `business.businesses.feature_mode` is no longer read (the column stays).
- The owner may switch optional packs on or off (Settings, "আরও সুবিধা", `/api/v1/business-features`, table `business.business_packs`, migration 040).
- Features of a business: core, sub-industry default packs, business type packs and its own enabled packs, limited by the plan.
- A screen may disappear although the business holds data in it; the data stays, and an optional pack brings the screen back.
- The old business type map (`legacy-business-type-map.json`) stays: it gives the older type ids their sub-industry.

# Grameen Implementation Plan (v2)

Supersedes the phase layout in `platform-roadmap.md`. Sprint 0 detail stays in `sprint-0-tasks.md`.

> **Update 2026-11-21:** from S4 on, the order of work is set by `industry-platform-plan.md` (one platform for every industry: separate businesses and branches, local staff roles, taxonomy + capability packs + size tiers, industry sign-up and billing, then gap fill). S4 below is split into its Phases 1-4. S5-S14 (POS sync, marketplace) keep their detail here and appear there as Phases 6 and 8. Rules: ADR-010 to ADR-013 in `adr/decisions.md`.

## 1. Agreed architecture

- **GiLab Auth Server** is the single SSO for the whole ecosystem: business users, vendors, shoppers, POS, mobile. No app keeps its own password system.
- **Grameen Business is the one system of record** (products, stock, customers, sales, accounting). Every sale is stored once with a `channel`: `store`, `pos`, `website`, `grameenbazaar`.
- **Grameen Vendor = a free plan** of Grameen Business. A free vendor is a normal tenant with a reduced menu. Upgrading changes the plan; nothing moves between databases.
- **Grameen Bazaar** = separate storefront apps (web first, mobile later) over a **marketplace module** in the backend: buyers, carts, checkout, commission, payouts, reviews. Shoppers are GiLab accounts with a buyer profile, not tenants.
- **Bazaar reads from a search index** that the ERP keeps fresh through events. The index is derived data. Checkout re-checks price and stock live.
- **The marketplace API runs as a separate deployment** of the same codebase, so shopper traffic cannot slow down POS.

### Assumptions (change if wrong)
- Free "Grameen Vendor" limits: 1 user, 1 location, up to 100 products, marketplace selling only (no POS, HR, accounting or website).
- Bazaar collects customer payment, pays vendors on a schedule, takes commission per category.
- Team: 2 backend, 1 frontend, 1 POS (.NET), 1 QA/PM; a mobile developer joins from Sprint 10. With fewer people, stretch the sprints, keep the order.

## 2. Milestones

| Milestone | End of | What is true |
|---|---|---|
| **M0** Foundation | S0 | ADRs accepted, CI green, tenants proven isolated, GiLab integration understood |
| **M1** ERP alpha | S4 | A shop runs a full day on web ERP, real plans and limits enforced |
| **M2** ERP + POS pilot | S7 | 5-10 pilot shops using ERP and desktop POS, including offline days |
| **M3** Vendor beta | S10 | Subscribers publish products; free vendors sign up and manage listings |
| **M4** Bazaar soft launch | S14 | Live storefront in one city, real orders, commissions and payouts |
| **M5** Ecosystem | S22 | Mobile apps, own websites, hardware kits and services |

About 4 months to M2, 7 months to M4, 11 months to M5.

## 3. Sprint plan (2 weeks each)

### S0: Foundation and audit
Full list in `sprint-0-tasks.md`. Updates from the agreed architecture:
- **ADR-1:** tenant identity from GiLab; "Grameen Vendor" is a plan, not a tenant type; decide whether one GiLab user may own several tenants.
- **ADR-2:** listing = a `published` state plus per-channel settings on the ERP product; no upgrade migration.
- **ADR-8:** Bazaar = separate storefronts + marketplace module, separate deployment.
- **New task:** study the GiLab Auth API (login, token format and refresh, roles, company/tenant mapping, buyer accounts, webhook or introspection options) and write `docs/gilab-auth-integration.md`.
- **Exit:** M0.

### S1: Identity, tenancy and plans
- GiLab SSO in frontend and backend: login, register, logout, token refresh, role mapping; remove leftovers of local auth.
- Rework the tenant model per ADR-1 (the schema currently enforces one tenant per user and has a plan enum).
- Plans as data: `plan`, `plan_feature`, `plan_limit` tables; seed Free "Grameen Vendor", Dokandar, Byabshayi, Enterprise; API `GET /plans`; middleware that enforces limits (users, products, locations) and feature flags.
- Frontend: menu and routes driven by entitlements; `plans.js` replaced by the API.
- Tests: two-tenant isolation suite in CI; entitlement tests.
- **Done when:** a new GiLab user registers, picks a plan, and sees only the modules that plan allows.

### S2: ERP wiring, part 1 (sales side)
- POS web checkout wired to `createPosSale`; receipts; sale `channel` column and default.
- Variations/variants, returns and exchanges, warranty pages on real APIs.
- Stock ledger (movements table) so every stock change is traceable; prepare reservation columns for S10.
- Business-type engine v1: module sets per business type (grocery, pharmacy, mobile/electronics, restaurant, wholesale, service) driving the UI.
- **Done when:** these pages contain no mock data.

### S3: ERP wiring, part 2 (money side)
- Accounting, halkhata (customer dues), analytics, analysis pages and dashboard charts on real APIs.
- Purchase-to-stock flow and supplier payments; expenses; cash book.
- Reports: P&L, balance sheet basics, VAT summary; PDF/Excel export.
- **Done when:** the daily cycle (buy, stock, sell, collect, close the day) reconciles to the taka in tests.

### S4: Subscription billing, roles and import; M1
- Subscription lifecycle: trial, payment through the existing gateway, renewal, upgrade/downgrade, grace period, invoices.
- Roles and permissions (owner, manager, cashier, accountant) enforced in API and UI; audit log.
- Excel import for products, customers, opening stock; cloud backup and data export.
- Security pass (input validation, rate limits, payment IPN verification).
- **Exit:** M1.

### S5: POS sync (backend and desktop)
- Backend: idempotent offline sale upload (client UUID), delta pull for products/prices/customers with cursors, stock sync rules, device registration, per-terminal receipt numbering.
- Desktop: sync queue with retry and visible status, conflict handling, login through GiLab with offline grace.
- Replace demo data paths in the POS with real sync.
- **Done when:** a terminal sells offline for a day, reconnects, and the ERP matches exactly.

### S6: POS counter features
- Held bills, returns/exchanges, discounts with approval, split payments (cash, bKash/Nagad, card), shift open/close with cash count and Z-report.
- Weighing scale, customer display, batch/expiry and IMEI capture at scan, multi-terminal per location.
- **Done when:** a cashier handles the full shift without touching the web ERP.

### S7: POS hardening and pilot; M2
- Licence and entitlement check tied to the plan (terminal limits, offline grace), auto-update, crash logging, encrypted local DB, installer pipeline.
- Hardware test matrix (printers, scanners, drawers) and a supported-devices list for the counter kits.
- Pilot onboarding with 5-10 shops; support runbook; fix list.
- **Exit:** M2. Counter kits can start selling (offering plan Phase 1).

### S8: Marketplace foundation in the ERP
- Publish flow: tenant switch "Sell on Grameen Bazaar" (one click), per-product select and bulk select, price override, stock mode and buffer, listing status (draft, pending review, live, paused, rejected).
- Outbox/event stream from the ERP (product, price, stock changes) feeding the search index; published-product read API; image handling for public delivery.
- Marketplace module skeleton as a separate deployment; shared GiLab auth; admin moderation queue (basic).
- **Done when:** a published product appears in the index within seconds of an edit, and unpublished products disappear.

### S9: Vendors and the free plan
- Grameen Vendor signup (GiLab account, shop profile, KYC: NID, trade licence, payout account), reduced vendor menu through entitlements, quick-add product (mobile-friendly form with camera/image upload), vendor dashboard v1 (listings, orders, payouts).
- Plan limits and "upgrade to unlock" prompts; upgrade flow = pay and flip plan; verify a free vendor's products and orders are intact after upgrade.
- Verification states for vendors (new, verified, suspended).
- **Done when:** a vendor signs up free, lists 10 products, upgrades, and sees POS, accounting and HR appear with all data in place.

### S10: Orders, checkout backend and money; M3
- Buyer profiles (GiLab accounts), addresses, carts, multi-vendor checkout split into vendor orders.
- Stock reservation with expiry, order state machine (placed, paid, packed, shipped, delivered, returned/refunded), vendor order inbox with notifications.
- Payment gateway integration for buyers (bKash, Nagad, cards, COD), double-entry ledger, commission rules by category, vendor wallet, payout runs with holds for new sellers.
- Order lands in the vendor's ERP as a normal sale with `channel = grameenbazaar`, visible in all reports.
- Mobile developer starts Flutter ERP/POS (Phase 5 below) in parallel.
- **Exit:** M3: orders and payouts verified end to end against a test storefront.

### S11: Storefront web v1
- New Bazaar web app (SEO-friendly server rendering, Bengali first): home, categories, brands, search with filters, product page with multi-vendor offers, vendor store pages.
- Search index tuning (Bengali and English, typo tolerance), caching, CDN, image optimisation.
- **Done when:** a shopper can find any published product and open its page fast on a mid-range phone.

### S12: Checkout, tracking, logistics
- Cart, checkout, order tracking, notifications (SMS, WhatsApp, email, push-ready).
- Courier integration (Pathao, Steadfast) with shipping rates, COD reconciliation; returns and refunds flow.
- **Done when:** a test order travels from checkout to delivered, with payout and ERP sale recorded correctly.

### S13: Trust, admin and launch prep
- Reviews and ratings, vendor scoring, fraud rules, coupons and promotions.
- Admin console: vendors, listings, commissions, disputes, payouts, reports.
- Load and failure testing (marketplace spikes must not affect POS sync), observability and alerting, legal pages, support playbook.
- **Done when:** a rehearsal launch with staff-placed orders passes without manual fixes.

### S14: Soft launch; M4
- One city, about 50 vendors (ERP subscribers who opt in plus assisted free vendors), limited categories.
- Daily review of orders, payouts and support; fix list; tune commission and shipping.
- **Exit:** M4.

### S12-S18 (parallel track): Mobile apps
- **Flutter Business app (`business-mobile`):** GiLab login, dashboard, quick sale, stock check, quick product add with camera barcode, dues/halkhata, push alerts (low stock, new Bazaar order). Then mobile POS with Bluetooth printer and scanner (the Starter Counter kit), with the same offline sync contract as desktop.
- **Bazaar mobile app:** starts after the web storefront is stable, on the same APIs.

### S16-S22: Websites, kits and services
- **Grameen Sites:** storefront generated from the ERP catalog (themes), domain search and purchase through a registrar API, hosting and SSL, yearly renewal billing and reminders, orders flow in with `channel = website`.
- **Counter kits and services** from `offering-plan.md`: hardware catalogue, cart, installation requests, SMS wallet, payments, loyalty, financing, accounting services.
- **Exit:** M5.

## 4. Cross-cutting rules (every sprint)
- **Definition of done:** tests pass in CI, no mock data, API in the OpenAPI spec, reviewed PR, Bengali and English strings, entitlement checks on new features.
- **Every tenant-owned query is filtered by tenant**, and new tables join the two-tenant isolation test.
- **Money is a ledger**, never a mutable balance. Every payout and refund traces to entries.
- **Events over polling** between ERP, index and marketplace; consumers must be idempotent.
- **Feature flags** for anything marketplace-related so the ERP can ship independently.
- **Demo at every sprint end** to a pilot shop or an internal stakeholder.

## 5. Dependencies and critical path
1. GiLab Auth details (S0) gate S1 and everything after.
2. Plans/entitlements (S1) gate the free vendor plan (S9), POS licensing (S7) and billing (S4).
3. Stock ledger and `channel` (S2) gate reservation and Bazaar orders (S10).
4. Idempotent sync rules (S5) are reused by mobile POS and the marketplace outbox.
5. Business answers needed before S9: commission model, payout schedule, free plan limits, KYC requirements, pilot city.

## 6. Main risks
| Risk | Response |
|---|---|
| GiLab Auth lacks something we need (buyer accounts, tenant claims, webhooks) | Study it in S0; raise gaps with the auth team immediately; agree a contract |
| Public traffic and spikes hurt ERP and POS | Separate marketplace deployment, index and CDN, rate limits, load tests in S13 |
| Free vendors abuse the free plan (fake or low-quality listings) | KYC, moderation queue, product caps, payout holds, ratings |
| Oversell between POS, ERP and Bazaar | Stock ledger, reservations with expiry, per-listing buffer |
| Offline POS conflicts | Idempotent uploads, server-authoritative stock, documented rules |
| Tenant data leaks | Isolation tests in CI, query review, no raw cross-tenant joins |
| Scope across five surfaces | Ship M1-M2 before marketplace work; keep the mobile team parallel but on the shared API only |
| Legal and tax (VAT receipts, e-commerce rules, vendor KYC) | Legal review in S0 (H4) and again before S13 |

## 7. What to do next
1. Confirm the free plan limits and the open business questions.
2. Start S0 from `sprint-0-tasks.md`, adding the GiLab Auth study first.
3. Turn S1 and S2 into tickets (I can break each down to stories with estimates once S0's audit results are in).

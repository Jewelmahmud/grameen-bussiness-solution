# Grameen Platform Roadmap

## 1. The big picture

| Product | What it is | Money | Status |
|---|---|---|---|
| **Grameen Business ERP** (web, `business-frontend` + `business-backend`) | Multi-tenant ERP for every business type in Bangladesh except factory/production | Subscription | In progress, core inventory pages wired to API |
| **Grameen POS Desktop** (`business-pos`, WPF .NET 8) | Offline-first checkout terminal | Included in plan | Built, login/cart/print/scan/offline queue exist |
| **Grameen Business Mobile** (`business-mobile`, Flutter) | Mobile ERP + mobile POS | Included in plan | Later |
| **GrameenBazaar** (separate app) | Free multivendor marketplace | Commission on sales | Later |
| **Grameen Sites** | Own website for subscribers | Yearly hosting + domain | Later |
| **Counter Kit and services** | Hardware, SMS, payments, finance (see `offering-plan.md`) | Margin, usage, commission | Later |

**Focus now: ERP + Desktop POS.** Everything else must be *designed for* now, even if it is not built yet.

## 2. What exists today (from the code)
- **Backend:** Express, one route file per domain: accounting, catalog, customers, finance, HR, inventory, logistics, purchasing, reports, sales, payments, subscription plans, tenants, tenant modules/settings, business types and categories, locations, variants, notifications, POS (including `/sync/offline-sales` and `/sync/inventory`), and a `marketplace*` set (categories, brands, products), plus admin routes. Auth goes to an external auth server (`auth.grameenbazaar.com`).
- **Frontend:** inventory, contacts, HR/payroll, reports and dashboard pages are wired to the API through `ErpApiService`. Still static or mock: POS checkout, variations, warranty, returns, accounting, halkhata, analytics. Landing page and registration with plan picker exist.
- **POS desktop:** WPF, MVVM, SQLite local cache, ESC/POS printing, barcode scanner, payment terminal service, Bengali/English localization, installer script.
- **Gaps against your vision:** no listing/publish flag per product, no vendor (non-subscriber) concept, no commission/order-split model, no website tenant, no mobile app beyond a scaffold. Marketplace models today look like an admin-managed catalog (categories/brands/products), not per-vendor listings; verify this in Sprint 0.

## 3. Key architecture decisions (make these first)

1. **One identity, two roles.** One account system (the existing auth server) with two *tenant types*: `erp_subscriber` and `marketplace_vendor`. A free vendor is a tenant with no ERP subscription. If they later subscribe, the same tenant is upgraded and their products and orders carry over. This is what makes "vendors without ERP can still sell" and "free vendors can upgrade" work with no migration.
2. **Product has a listing layer.** The ERP product stays the source of truth. A separate `marketplace_listing` (product_id, tenant_id, enabled, price override, listed quantity or stock mode, status: draft/pending/live/rejected) holds marketplace state. "One-click turn on selling" is a tenant flag `marketplace_enabled`; "choose which products" is per-listing. Free vendors create products through a lightweight catalog form that writes the same product table with a `source = marketplace_only` marker.
3. **Marketplace is a separate app and separate service, shared data contract.** GrameenBazaar reads listings via a public API (or a replicated read model), never ERP tables directly. Stock changes flow ERP to listing; orders flow Bazaar to ERP as normal sales orders (`channel = grameenbazaar`).
4. **Stock safety.** Reserve stock when an order is placed, deduct on fulfilment; the POS and ERP both change the same stock, so reservation + a stock ledger avoids overselling.
5. **Money flow.** Customer pays the platform, platform splits: vendor payout minus commission minus payment fee; payout schedule and wallet per vendor. Design a ledger (double entry) for this before building checkout.
6. **Plans become entitlements.** Move limits (branches, staff, SKUs, SMS, terminals) and features (marketplace, website, HR, batch tracking) into a plan-feature table that the backend enforces and the frontend reads. Today the plans are text on the landing page (`src/config/plans.js`); they must be the same data.
7. **Offline-first POS contract.** Idempotent sale upload (client-generated UUID), versioned delta sync of products/prices/customers, conflict rules, and a sync status the cashier can see.
8. **Multi-channel orders.** Sale gets a `channel`: pos, web-erp, mobile-pos, grameenbazaar, own-website. Reports can then split by channel.

## 4. Roadmap

Sprints are 2 weeks. Each phase ends with something sellable or demoable.

### Phase 0: Foundation and audit (Sprint 0, 1 sprint)
- Audit backend vs. database: confirm every route has a model, schema matches `schema.sql`, fix `docs/` (only a Postman collection exists), write the OpenAPI spec from the routes.
- Confirm the tenant model and the marketplace tables (see decision 1 and 2), then write the data-model ADR.
- Set up environments (dev, staging, prod), CI that runs tests, lint and build on every PR, and seed data per business type.
- Decide the stack for GrameenBazaar and the mobile apps (the mobile folder is Flutter already).
- **Exit:** approved ADRs for decisions 1-8, green CI, API spec published.

### Phase 1: ERP core complete (Sprints 1-4)
Goal: a shopkeeper can run a whole day on the web ERP without touching mock data.
- **S1: Finish wiring.** Variations, warranty, returns, accounting, halkhata, analytics pages to real APIs; dashboard chart data; error/loading/empty states; remove remaining mock code.
- **S2: Business-type engine.** Business types and modules drive the UI: pharmacy (batch/expiry), mobile/electronics (IMEI, warranty), grocery (weights/units), restaurant, wholesale, service. Module toggles per tenant enforced in the menu and in the API.
- **S3: Subscription and entitlements.** Plan table with features and limits, trial, upgrade/downgrade, invoices, payment through the existing payment gateway, grace/expiry behavior, usage meters. Wire `plans.js` to this data.
- **S4: Quality pass.** Roles and permissions (cashier, manager, accountant), audit log, data import (Excel for products/customers/opening stock), PDF/Excel exports, backup. Test coverage on sales, stock and accounting posting. Security review.
- **Exit:** pilot with 5-10 real shops; fix list from pilots.

### Phase 2: POS Desktop production-ready (Sprints 3-6, overlaps Phase 1)
- **S3-4: Real sync.** Idempotent offline sales upload (`/pos/sync/offline-sales`), delta pull for products/prices/customers, stock sync, sync queue UI with retry, conflict handling, clock and receipt-number rules.
- **S5: Counter features.** Held bills, returns/exchanges, discounts and approvals, split payments (cash/bKash/card), weighing scale, customer display, shift open/close with cash count and Z-report, multi-terminal per branch, batch/expiry and IMEI at scan.
- **S6: Hardening.** Auto-update, installer + licensing tied to the subscription (the terminal checks entitlement; grace period offline), crash logging, data encryption at rest, device test matrix (printers, scanners, drawers).
- **Exit:** POS runs a full week offline and reconciles with ERP to the taka. Counter-kit bundles can be sold (offering plan Phase 1).

### Phase 3: Marketplace foundations in the ERP (Sprints 7-9)
- **S7: Listing layer.** `marketplace_listing` table and API; "Sell on GrameenBazaar" master switch in ERP settings; per-product select/bulk-select, price override, stock sync mode; listing status and moderation.
- **S8: Vendor onboarding (non-subscribers).** Marketplace-only vendor signup, light catalog manager, vendor profile and KYC (NID, trade licence, bank/bKash payout account), vendor dashboard v1 (products, orders, payouts). Upgrade-to-ERP flow keeps their data.
- **S9: Order contract + ledger.** Order API (placed, paid, packed, shipped, delivered, returned), order to ERP sale with `channel = grameenbazaar`, stock reservation, commission rules by category (percentage and caps), vendor wallet ledger and payout runs. Admin console: vendors, listings, commissions, disputes.
- **Exit:** orders can be placed through a test storefront against live ERP stock.

### Phase 4: GrameenBazaar app (Sprints 10-14)
- **S10-11:** Storefront web (SEO, Bengali-first, category/brand browse, search, product pages with multi-vendor offers, vendor store pages).
- **S12:** Cart and checkout (multi-vendor cart split into vendor orders), payments (bKash, Nagad, cards, COD), order tracking, notifications (SMS/WhatsApp).
- **S13:** Logistics: courier integration (Pathao, Steadfast; existing `logisticsRoutes`), shipping rates, COD reconciliation, returns/refunds.
- **S14:** Reviews, ratings, vendor scoring, fraud rules, coupons and promotions, seller ads (later monetization). Soft launch in one city with ~50 vendors.
- **Exit:** live marketplace, first commissions earned, payouts working.

### Phase 5: Mobile apps (Sprints 12-18, parallel team)
- **Mobile ERP/POS (Flutter, `business-mobile`):** start with sales, stock check, quick product add (camera barcode), khata/dues, daily summary, push notifications for low stock and new Bazaar orders; offline queue like the desktop. Then mobile POS with Bluetooth printer and scanner (this is the "Starter Counter" kit).
- **GrameenBazaar mobile app:** after the web storefront is stable; same APIs.

### Phase 6: Own website, hardware, services (Sprints 16-22)
- **Grameen Sites:** auto-generated store from ERP catalog (a few themes), domain search and purchase through a registrar API, hosting and SSL provisioning, yearly renewal billing and reminders, orders flow into ERP with `channel = website`.
- **Counter Kit and services:** hardware catalogue and cart, installation requests, SMS wallet, payments, loyalty, financing and accounting services as described in `offering-plan.md`.

## 5. Timeline view

| Sprint | 0 | 1-2 | 3-4 | 5-6 | 7-9 | 10-14 | 12-18 | 16-22 |
|---|---|---|---|---|---|---|---|---|
| ERP | audit | finish wiring, biz types | plans, quality | pilots | listing + vendors | marketplace API | | |
| POS | | | sync | counter features, hardening | | | | |
| Bazaar | | | | | foundation | storefront, checkout | app | |
| Mobile | | | | | | | build | |
| Sites/Kits | | | | | | | | build |

About 5 months to a sellable ERP + POS, about 8-9 months to a live marketplace, and about 12 months for the full ecosystem. Dates assume 3-5 engineers and shift with team size.

## 6. Landing page and website work tied to the roadmap
- After Phase 1: pricing wired to real plans, a plan comparison with entitlements, a business-type page per segment.
- After Phase 2: POS download page, hardware compatibility list, Counter Kit section.
- After Phase 3: "Sell on GrameenBazaar" section and vendor sign-up page.
- After Phase 6: "Your own website" section with domain search.

## 7. Risks and mitigations
- **Overselling across POS, ERP and marketplace:** stock ledger + reservations (decision 4), and a per-listing buffer quantity.
- **Offline conflicts at the POS:** idempotent uploads, server-authoritative stock, clear rules documented.
- **Marketplace cold start:** seed with ERP subscribers who opt in, onboard free vendors with assisted listing, start with one city and a few categories.
- **Trust and fraud on a free marketplace:** vendor KYC, listing moderation, COD verification, ratings, payout holds for new vendors.
- **Scope across 6 products:** keep one backend and one identity; ship Phase 1-2 before starting any new surface; parallelize only the mobile team.
- **Tenant data isolation:** enforce `tenant_id` in every query via middleware, with automated tests.
- **Compliance:** NBR VAT receipts, vendor tax rules, data protection; check marketplace e-commerce rules in Bangladesh with a lawyer before launch.

## 8. Decisions needed from you
1. Commission model: flat percentage or per-category rates? Any fee for free vendors (payment fee passed through)?
2. Who collects customer money: platform (escrow-style, recommended) or vendor directly?
3. Is GrameenBazaar logistics handled by couriers only, or do we run our own delivery later?
4. Should free vendors use the same web ERP UI in a reduced mode, or a separate simple vendor app?
5. Team size and whether mobile can start in parallel.
6. Pilot city and the first business types to focus on.

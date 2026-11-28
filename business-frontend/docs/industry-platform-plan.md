# Industry platform plan

Status: **v2, 2026-11-21. Direction approved by the owner; the items in §6 are still open.** This plan sets the order of work from S4 onward and replaces `HANDOFF.md` §6 before 2026-11-21. The sprint details for S5-S22 in `implementation-plan.md` still apply where a phase below says "unchanged".

Inputs:
- `../../bangladesh-business-erp-features.md`: the feature list (44 sections), compared with the code on 2026-11-20.
- `../../bangladesh_erp_industry_taxonomy.json`: **the source of truth for industries and capability packs.** The owner wrote v1.0.0; v1.1.0 (2026-11-21) adds what is described in its `changelog`.
- ADR-010 to ADR-013 in `adr/decisions.md`: the architecture rules this plan follows.

## 1. Owner decisions

1. **Fill the gaps and remove nothing.** Every feature built so far stays. New work goes on top.
2. **One platform for every industry.** A business sees only the modules and features its industry needs.
3. **Industry comes from the taxonomy.** The three levels are industry group, then sub-industry, then business type. Capability packs are reusable across sub-industries.
   - Removed from the taxonomy: hospitals (general and specialized), universities, microfinance and microcredit, insurance agencies and companies.
4. **The industry belongs to each business, not to the owner's account.**
   - One owner (one tenant, one login) may own several businesses in different industries, for example a medicine shop and a grocery. Each business has its own dashboard and its own features. They are never mixed.
   - **Branches of one business** (for example a hardware business in several places) share that business's industry, features, books, customers and suppliers.
5. **Supermarkets get the broadest pack set.** A supermarket sells everything from one store. Every other business type gets only the packs it needs.
6. **Each business keeps its own books, customers and suppliers.** The owner gets a combined view, which is read-only.
7. **Staff roles live only in our database.**
   - GiLab `grameen_business_tenant` = the **owner**. The owner will remove `grameen_business_owner` from GiLab. Our code does not use the GiLab roles `grameen_business_manager`, `cashier`, `accountant` or `staff`.
   - **Manager, accountant, cashier and staff** exist only in the Grameen Business database, per tenant.
   - GiLab keeps identity: name, phone, password, login and OTP.
   - **To add staff, the owner searches by mobile number.**
     - If the person has a GiLab account, they are added to the local role.
     - If not, our backend first creates a `saas_user` account in GiLab, then adds the member row.
8. **The "no factory or production" rule is lifted.** Production sub-industries come in later phases (see Phase 10).

## 2. How a business gets its features

```
owner (tenant, one login, GiLab grameen_business_tenant)
 ├─ plan tier ......................... price, limits (users, businesses, products, SMS)
 ├─ business A: "Rahim Pharmacy" ...... business type → sub-industry pharmacy_medical_retail
 │    ├─ default packs of the sub-industry + extra packs of the business type
 │    ├─ own books, customers, suppliers, staff scope
 │    └─ branches (main branch, branch 2 ...) share all of A
 └─ business B: "Rahim Grocery" ....... business type → sub-industry retail_supermarkets_ecommerce
      └─ ... (separate dashboard, books, customers, suppliers)
```

- **Features of a business** = universal core + the packs of its sub-industry + the extra packs of its business type (`business_type_overrides`). The plan tier then limits these to what it includes.
- **Pack status** (`build_status` in the taxonomy): a pack that is not built shows as "coming soon". It never shows a broken screen.
- **Sub-industry status** (`status` in the taxonomy):
  - `available`: open at sign-up. Today that covers retail/supermarket, pharmacy, electronics, wholesale and General.
  - `planned`: open at sign-up. The business starts with the packs that exist so far.
  - `future`: hidden at sign-up. Today that covers financial services, natural resources and utilities.
- **Existing tenants change nothing.**
  - Legacy tenants (no `plan_code`) keep full access.
  - Every existing business is mapped to General unless its old business type matches a sub-industry. Either way, its effective features must stay exactly what they are now. A test checks this.
  - Grameen Vendor (free) stays a plan with marketplace selling only.

## 3. Architecture rules (ADR-010 to ADR-013)

- **Core plus packs, as a modular monolith.**
  - The **universal core** is the `universal_erp_core` list in the taxonomy: organisation and branches, users and roles, customers, suppliers, catalogue, basic inventory, sales and purchases, customer credit (halkhata), invoicing, expenses, accounting, cash and bank, tax/VAT setup, reports, documents, notifications and audit logs.
  - A **capability pack** adds its own tables (its own schema, e.g. `farm.*`), routes, screens, feature keys, stock movement types, posting rules and report tiles.
- **Packs depend on the core. The core never imports a pack.** Never write `if (industry === ...)` or `if (pack === ...)` in core code. Packs plug in through registries:
  - features (`src/plans/entitlements.js` `FEATURES`)
  - modules (`src/modules/moduleCodes.js` and frontend `src/config/modules.js`, merged into one list)
  - stock movement types (`src/inventory/stockLedger.js` `TYPES`)
  - posting rules (`src/finance/postingRules.js`)
  - menu entries
- **Data scope:** every business-owned row carries `tenant_uuid` and `business_uuid`. Every query filters by both. A two-business isolation test runs alongside the two-tenant test.
- **Identity:**
  - GiLab says who someone is.
  - `core.tenant_members` says where they work and in which role.
  - The plan and packs say what the business may use.
- **The marketplace stays a separate deployment** (ADR-008). Packs live in the ERP deployment, and the frontend lazy-loads each pack's screens.
- **One pack at a time.** Each pack has its own migrations, its own test folder and a definition of done.

## 4. Working rules for every phase

These apply to every agent (Claude and Gemini). See `../../GEMINI.md` and `HANDOFF.md` §4.
- **Test-driven:** write the failing test first, watch it fail for the right reason, then write the code.
- **Backend tests never touch the real database.** Mock it with `jest.mock('../src/config/database', () => require('./helpers/noDb'))`.
- **Check new SQL against the real schema** in a transaction that is rolled back. Check UI in the browser.
- **Claim work in `agent-worklog.md` before starting it.** Don't edit files another agent has claimed.
- **No commits or pushes** unless the owner asks. Ask before any change to the local database.

## 5. Phases

### Phase 1: separate businesses and branches (S4a, ~1.5-2 sprints)
This phase comes first because staff scope, packs and every gap-fill feature are built per business.

**What is per business today** (checked in `schema.sql`, 2026-11-21):
- **Already per business:** `catalog.products`, `inventory.stock`, `inventory.warehouses`, `sales.orders`.
- **Per tenant only:**
  - finance: `chart_of_accounts`, `journal_entries`, `general_ledger`, `payments`, `expenses` (plus categories and payment methods)
  - customers: `sales.tenant_customers` (dues, credit limit, opening due)
  - purchasing: `suppliers`, `purchase_orders` (plus returns)
  - HR: `hr.employees`
- At the start of the phase, survey the other tenant-owned tables too (returns, warranty, payroll, settings).

**Migration** (additive only):
1. Add `business_uuid` to every per-tenant table.
2. Fill it with the tenant's primary business.
3. Make it required.
4. Add an index on (tenant, business).

**Rules:**
- **Books are per business.** Each business has its own default chart, opening balances, journal, ledger, cash book and reports. The bookkeeper posts to the business of the sale, expense or PO.
- **Document numbers are counted per business:** `JE-`, `PAY-`, `EXP-`, `PO-`, `PR-` and `CUS-`. The advisory-lock key includes the business.
- **Customers:** the person (`sales.customers`) is shared across businesses, but the link to a shop is per business (due, credit limit, opening due, `CUS-` number).
- **Per business:** suppliers, POs, supplier payments, expenses and employees.
- **Ownership checks include the business.** An id that belongs to another business of the same tenant is refused (400/404), exactly like an id from another tenant.

**Active business on each request:** sent as the `X-Business-Id` header and checked against the tenant (and, from Phase 2, against the member's scope). If the header is missing, the tenant's primary business is used.

**Branches:** add `business.branches`, and create a main branch for every existing business. Warehouses, POS terminals, sales and staff scope point at a branch. Sales, stock and the cash book get a branch filter.

**Business switcher and owner view:** each business has its own menu and dashboard. The owner also gets a "সব ব্যবসা" summary that adds up sales, cash, dues and P&L across businesses (read-only).

**Done when:**
- One owner with a pharmacy and a grocery has two separate charts, trial balances, cash books, halkhatas and supplier lists.
- A grocery expense is not in the pharmacy's P&L.
- The owner summary equals the sum of both businesses.
- A single-business tenant's figures are unchanged after the migration.

### Phase 2: staff roles and memberships (S4b, ~1 sprint)

**Roles:**
- `src/auth/roles.js`: owner = GiLab `grameen_business_tenant`, implied by `core.tenants.user_id`.
- Local roles: `manager`, `accountant`, `cashier` and `staff`.

**Proposed permission matrix:**
- **Owner:** everything, including billing, staff and settings.
- **Manager:** everything in their business(es) except billing and staff. Can approve.
- **Accountant:** finance, accounting, expenses, halkhata and reports. Can read sales and purchases. Cannot sell at the POS or adjust stock.
- **Cashier:** POS, their own sales, customer lookup and create, due collection, and read-only stock. No price or discount override.
- **Staff:** read stock and products, receive goods, stock counts. Nothing involving money.

**The GiLab side already exists** (checked in `../../../grameenauthserver/src/routes/appUsers.ts`, 2026-11-21):
- **Trusted-app endpoints:**
  - `POST /api/v1/apps/users/lookup {phone}`: exact match only. Returns 404 `USER_NOT_FOUND` if there is no account. GiLab staff and admin accounts are never returned.
  - `POST /api/v1/apps/users/:userId/roles {roleName: "saas_user"}`: safe to repeat.
- **Public endpoint:** `POST /api/v1/registration` with `roleName: saas_user`.
- Trusted-app calls need the headers `X-Application-ID`, `X-Client-Secret` and `X-End-User-IP`. **Grameen Business has to be on GiLab's `trustedServerApplicationIds` list.** The secret goes in the backend `.env` only, never in the browser.

**Add-staff flow** (owner screen "স্টাফ"):
1. The owner types a mobile number, and our backend calls lookup.
2. **Found:** show the person's GiLab name. The owner picks a role, business/branch and (for cashier/staff) warehouse. The backend grants `saas_user` and inserts the member row.
3. **Not found:** the owner enters first and last name, mobile, an optional email and a starting password. The backend registers a `saas_user` (with the Grameen Bazaar company id), then inserts the member row. The staff member verifies their phone by OTP at first login.
4. Retrying never creates a second account or a second member row (lookup runs first; tenant + user is unique).

**Schema:** add `core.tenant_members` with:
- tenant, GiLab user id, role
- business scope (null = all) and branch/warehouse scope
- status `active|suspended|removed`
- designation, phone copy, added_by, timestamps
- tenant + user unique

Each member also gets a `core.user_cache` row.

**Tenant resolution:**
- `TenantContext.resolve`: an owner is found by `tenants.user_id`, anyone else by an active membership. A person who works in several shops picks one at login.
- A new `requirePermission(module, action)` middleware sits next to `requireFeature`.
- Branch and warehouse scope are applied in queries.
- At login, a member goes to the dashboard, never to business setup.

**Also in this phase:**
- The owner can change a member's role or scope, suspend them, or remove them. Removing ends the membership only; the GiLab account stays.
- The `users` plan limit counts the owner plus active members.
- Audit log v1 (`core.audit_log`) covers money, stock and staff changes.
- The menu and buttons follow permissions. `/me/entitlements` also returns the member's role and permissions.

**Done when:**
- The owner adds an existing GiLab user as cashier and creates a new account for an accountant.
- The cashier sees only POS and can sell. The accountant cannot sell.
- Requests outside a member's permissions get a 403 with a Bangla message.
- A suspended member is refused at once.

### Phase 3: taxonomy, capability packs and size tiers (S4c, ~1.5 sprints)

**Load the taxonomy file into new tables** (the seed reads the JSON):
- `core.industry_groups`
- `core.sub_industries` (with status and default packs)
- `core.business_types` (new list, linked to a sub-industry)
- `core.capability_packs` (with build status and feature keys)
- `core.business_type_packs` (the overrides)
- `core.plan_pack_prices` (optional price per tier and pack)

**Map the 206 existing business types** (`business.business_types`) to sub-industries, keeping the old ids. Unmatched types go to `general_universal_erp`. Write the mapping table and review it with the owner.

**Other work:**
- Today's four plans become the size tiers, with the same codes.
- `entitlements.js` computes features per business: core + packs, limited by the tier. The 12 existing `requireFeature` gates keep working.
- `businessProfiles.js` (the regex profiles) is replaced by the sub-industry defaults.
- The registries from §3 are added: features, modules, movement types and posting rules.
- Frontend: routes are lazy-loaded per pack, and the menu is built from the business's effective features.

**Done when:**
- A test over every existing plan and the legacy tenant shows identical features before and after.
- A new pharmacy business on Byabshayi sees the pharmacy menu.
- A grocery under the same owner sees the retail menu.

### Phase 4: industry sign-up and billing (S4d, ~1 sprint) → **M1**

**Sign-up flow:**
1. Pick the industry group.
2. Pick the sub-industry (`future` ones are hidden).
3. Pick the business type.
4. See the plans and prices for that business type.
5. Pay or start a trial.

The landing and upgrade pages follow the same flow.

**Billing lifecycle:** trial, renewal, grace period, invoices, and upgrade/downgrade with the unused-days credit. Includes a real SSLCommerz sandbox payment, which needs valid sandbox credentials.

**Adding a second business** follows the answer to §6 question 2.

**Also carried over from the old S4:** Excel import (products, customers, opening stock), backup and export, and a security pass (rate limits).

### Phase 5: core gap fill, industry-free (S5-S8, in parallel with Phase 6)
Every item below becomes a core feature key or a capability pack feature, built per business from day one.
1. **Receivable and payable:** ageing reports, due dates and payment terms, SMS due reminders, supplier statement and balance, write-offs, advance payments. Halkhata slice 2: earlier due posted to the books, and the events, invitation and settings pages moved off mock data.
2. **Accounting slice 5:** reversing entries, damaged-return write-off, tax and shipping accounts, per-category expense accounts. Then cash flow statement, period and year close, bank accounts and bank book, cheques (including post-dated), bank reconciliation, petty cash and transfers between accounts.
3. **Inventory** (core plus the `inventory_warehouse` pack): transfers (check what already exists), physical counts and reconciliation, min/max and reorder levels with low-stock alerts, valuation (weighted average first, FIFO later) and dead-stock reports.
4. **`batch_serial_expiry` pack:** batch and expiry on top of the serial/IMEI tracking that's already built. This one pack unlocks pharmacy, supermarket, food and livestock.
5. **Sales documents:** quotations, sales orders, delivery challans, partial deliveries, proforma invoices, invoice PDF and sharing, partial payment at the time of sale, salesperson on a sale.
6. **Purchase documents:** requisitions, supplier bills, debit notes, price history, landed cost, editing a PO, purchase returns list.
7. **VAT (Bangladesh):**
   - First: TIN/BIN on the business, product VAT rate, VAT-inclusive and VAT-exclusive prices, VAT accounts, VAT summary, Mushak 6.3 invoice.
   - Later: TDS/withholding.
8. **Approvals:** configurable rules (discount over a limit, expense, purchase, stock adjustment, payment), approval history and reasons, and the POS price/discount override with a limit and a reason.
9. **Reports and cross-module:**
   - PDF/Excel export everywhere.
   - Analytics, Analysis and the dashboard chart moved off mock data.
   - Profitability reports and branch-wise reports.
   - Global search, an in-app notification centre, documents and attachments.
   - Bangla/English number and date formatting.
10. **Company settings:** fiscal year, branding, invoice settings, numbering per branch, working days and holidays.

### Phase 6: POS sync and counter (S5-S7, unchanged from `implementation-plan.md`) → **M2**
Covers offline sync, held bills, split payments, shift open and close with Z-report, multiple terminals, hardware and desktop serial capture. Uses the cashier role from Phase 2, and is the `pos_retail_operations` pack in full.

### Phase 7: capability packs for trading and services (one pack at a time)
The order brings `planned` sub-industries to `available` fastest:
1. **`promotions_loyalty`:** campaigns, coupons, loyalty points, vouchers. Unlocks retail and supermarket.
2. **`warranty_repair_jobs`:** repair job cards on top of the warranty that's already built. Unlocks electronics and automotive.
3. **`restaurant_kitchen`:** tables, kitchen tickets, menu and recipes, recipe-based stock use, food cost, wastage. Unlocks restaurants and hotel restaurants.
4. **`distribution_dealer`:** territories, routes, sales reps and targets, dealer credit, commission, collections.
5. **`precious_metals`:** gold rate, weight and karat pricing, making charge, old-gold exchange. Unlocks jewellery.
6. **`appointment_queue` + `subscription_recurring_billing`:** bookings, queues, recurring invoices. Unlocks personal care, events and professional services.
7. **`online_marketplace_channel`:** F-commerce orders and courier. The Grameen Bazaar part comes with Phase 8.

Each pack is done when a pilot business of a sub-industry it unlocks runs a full day without needing a module it doesn't use.

### Phase 8: marketplace (S8-S14, unchanged) → **M3, M4**

### Phase 9: packs for institutions, property, transport, agriculture
Build these in the order the owner chooses (§6, question 5):
- `hr_payroll_attendance`: audit what exists first.
- `patient_management` + `laboratory`: clinics and diagnostic centres only, no hospitals.
- `student_academic`: schools, coaching, training. No universities.
- `hotel_property_management`
- `property_management`
- `rental_asset`
- `fleet_delivery`
- `project_contract`
- `agriculture_farm`
- `cold_storage`
- `weighbridge`
- Asset register and depreciation, as part of the core.

### Phase 10: production
`manufacturing_production` covers BOM (multi-level), work orders, material issue, WIP, finished goods, wastage and costing. `quality_control` comes after it.

Sub-industries in order:
1. Food and agri processing (rice and flour mills)
2. Manufacturing (garments and textile first)
3. Construction, using `project_contract`

### Not planned (review later)
Financial services, natural resources and extraction, utilities and energy (all `future` in the taxonomy). Also: AI assistant, biometric devices, WhatsApp Business and maps. The mobile apps stay on the S12-S18 track.

## 6. Open questions for the owner
1. **Role permission matrix** (Phase 2): is it correct for each role?
2. **A second business in another industry:** its own subscription, or included in the tier's `businesses` limit?
3. **Prices:** the same tier price for every industry, or a price per pack (e.g. manufacturing costs more)?
4. **Taxonomy review.** I made four calls in v1.1.0, listed in its `changelog`. Do you agree with them?
   - Financial services and natural resources are marked `future`.
   - The default packs per sub-industry.
   - The supermarket and other extra packs.
   - The four duplicate business types, each given one home.
5. **Order of the Phase 9 packs.**
6. **GiLab trusted app:** add Grameen Business to the trusted-application list and issue its client secret (needed in Phase 2). Live GiLab must have the same `/api/v1/apps/users` routes as the local copy.

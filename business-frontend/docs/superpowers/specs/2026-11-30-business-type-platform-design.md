# Business-type platform: master plan

Date 2026-11-30. **This is the one document to open first.** It holds the owner's decisions, the phases and
where the work stands. Nothing in it is built yet.

Marks used below: **(owner)** the owner said or approved it; **(planner)** the planner's call, open to correction.

## 0. Start here (new session)

| Item | State on 2026-11-30 |
|---|---|
| This master plan | First version approved by the owner; later changes (dashboard groups, phases 3, 4, 9, 10) recorded here |
| Dashboard groups: `2026-11-30-dashboard-groups.md` | Groups accepted, farm-serving shops confirmed (owner) |
| Phase 1 task plan: `../plans/2026-11-30-phase1-business-type-menu.md` | Plan accepted (owner). **Not started.** How to run it (in one session, or with subagents) not chosen; one session recommended |
| Phases 2 to 10 | No detailed design or task plan yet |
| Code and database | Untouched by this plan |
| Git | These documents, Daraz phase 1 and the POS camera scanner are committed on branch `feature/daraz-pos-scanner-business-plan`, not merged into `main`, not pushed |

**Next action:** run the Phase 1 task plan, after the owner says how.

**Before running anything:**
- Read `docs/agent-worklog.md`; other Claude and Gemini sessions work in this repository.
- Start from `feature/daraz-pos-scanner-business-plan` (or `main` once it is merged): Daraz phase 1 changed
  `packs.js`, `entitlements.js` and `InventoryDashboard.js`, which Phase 1 also edits.
- Local database `dokan_db` had migrations up to 034 applied. Applying 035-040 and the taxonomy seed needs the
  owner's yes, with a backup first.
- No commits unless the owner asks. Test first, with the database mocked (`.env` points to a live one).

## 1. Intent (owner)

- A business picks its type at registration. On top of a core module, it gets the modules and a **whole
  dashboard** tailored to its business: not one extra menu item among screens that are the same for everyone.
  A mobile shop must not see restaurant, distribution or jewellery screens.
- Similar businesses share one tailored dashboard; not every type needs its own.
- No dashboard is built for educational institutes or farms. Shops that serve farmers (fertilizer, animal feed,
  veterinary and livestock supply, nursery, agricultural input) are needed.
- Products, variations and categories differ by business type.
- F-commerce orders sent by WhatsApp or Messenger message are picked up by an AI agent.
- There is **one Orders tab** for every order, with a channel filter (shop, website, Grameen Bazaar, Daraz,
  Facebook, WhatsApp). Each order shows where it came from.
- The Products page shows where each product is published, and publishes one or many products to Grameen
  Bazaar or Daraz. Separate Grameen Bazaar and Daraz menu items go away.
- Start with pharmacy, medicine, electronics and electrical, hardware and general store. Then gradually all
  sorts of business.

The business type list is `bangladesh_erp_industry_taxonomy.json` at the repository root: 7 groups,
24 sub-industries, 323 types.

**Success:** an owner of a supported type registers and, without setting anything up, finds a dashboard,
words, categories, product fields and units that fit the shop; every order is in one place; stock is right
whichever channel sold it.

### Non-goals for now
Vendor's own website (does not exist today; separate project), dashboards for education and farming, a separate
hand-built dashboard for each of the 323 types, the AI business assistant
(`../plans/2026-11-29-agentic-ai-architecture.md` beyond what order capture needs).

### Anti-goals
- Screens or core code branching on a business type name (`if pharmacy ...`).
- A "tailored" dashboard that is the generic one with a few items hidden or added.
- A business losing sight of data it already entered.
- A misread chat message reducing stock or creating a sale.
- A profile update overwriting an owner's own categories or products.

## 2. Current state (checked 2026-11-29 and 2026-11-30, code and local database)

| Area | Today |
|---|---|
| Menu | Filtered by type only when `businesses.feature_mode = 'packs'`. Older businesses are `'plan'`; legacy tenants (no plan) are never filtered. Menu shows everything while permissions load or if that request fails. |
| Dashboard home | Same for every type: six product and stock cards, stock charts, low stock. Only the POS buttons change. |
| Wording | "পণ্য", "বিক্রয়", "স্টক", "গ্রাহক" are written into the screens. |
| Variants | Records and stock rows can hold a variant, but sale lines do not record `variant_uuid` and POS reads only non-variant stock. |
| Batches | Stored as JSON in `products.attributes.batches`. Sales do not reduce batch quantities. |
| Units | Unit lists and conversion tables exist; sales and purchases do not convert (no buy by box, sell by strip). |
| Type setup | One product form for all. Local database: 0 categories, 0 variants, 0 variation templates (no seed in the repo). |
| Orders | `sales.orders` (channels `store, pos, website, grameenbazaar, mobile`) and a separate `channel.fcommerce_orders` with its own screen, free-text items and no stock effect. |
| Publishing | Grameen Bazaar listing page with bulk update on the backend. Daraz: connection only (Daraz phase 1, not verified against Daraz). |
| Vendor website | Only the `is_personal_website_enabled` switch and an unused `products.is_online` column. |
| Hardware shop | No such type in the taxonomy. The old "Hardware Store" type is mapped to supermarkets, marked uncertain. |

## 3. How tailoring works

**A group dashboard plus type adjustments (owner chose grouping; design is the planner's).** Each business type
belongs to one dashboard group. The group defines the whole dashboard; a type adjusts it.

| Part of the dashboard | Set by group | Adjusted by type |
|---|---|---|
| Menu: which screens, order, names | yes | rarely |
| Words (product, customer, sale and so on) | yes | yes |
| Home screen cards, charts and alerts | yes | yes |
| Quick actions and the main action | yes | rarely |
| Product or service form and list columns | yes | yes |
| Starter categories, variation sets, units | no | yes |
| Sales screen (counter, serial, job card, dealer order) | yes | rarely |
| Order stages | yes | no |
| Reports offered | yes | yes |
| Settings sections | yes | rarely |
| Receipt and invoice layout | yes | yes |

Approaches considered: one dashboard per sub-industry (rejected: one sub-industry mixes shops and repair
workshops); each of 323 types built separately (rejected: mostly duplicate work); **groups by way of working
(chosen)**.

**Storage (planner):** group and type profiles are data files shipped with the code, checked by tests. Screens
read the profile; the core never names a type. A database editor for profiles may come later. How a profile
applies: core → group → business type → the owner's own changes. Categories and units are copied into the
business at setup and then belong to the owner; everything else is read live; product field values stay in
`products.attributes`.

**Modules versus dashboard:** the group decides how the dashboard looks and works. Which features exist for a
business is still decided by capability packs (sub-industry, type, extra modules) and the plan.

## 4. Groups

Full type lists: `2026-11-30-dashboard-groups.md`.

| # | Group | Types | Built in | Features today |
|---|---|---|---|---|
| 1 | Shop counter | 26 | Phase 4 | exist |
| 3 | Medicine and medical supply | 7 | Phase 4 | exist; batch stock fixed in phase 2 |
| 4 | Device and equipment sales | 19 | Phase 4 | exist |
| 2 | Online seller | 3 | Phase 9 | needs the Orders tab (phase 5) |
| 5 | Repair and service jobs | 20 | Phase 9 | exist; tailoring and others need extras |
| 6 | Jewellery | 8 | Phase 9 | exist |
| 7 | Wholesale and distribution | 14 | Phase 9 | mostly; delivery fleet missing |
| 8 | Food service | 15 | Phase 9 | exist |
| 9 | Appointments and memberships | 11 | Phase 9 | mostly; cinemas and amusement parks need ticketing |
| 10-15 | Clinic; room booking; projects and professional services; manufacturing; property, rental and storage; transport | 134 | Phase 10 | new modules needed |

Not built: education (14 types) and farming (23 types) (owner). Future in the taxonomy: finance, natural
resources, utilities (30 types).

Building the three groups of the owner's first types first, then the other six ready groups, then the new-module
groups, is the planner's order; the owner has not answered whether all fifteen are wanted.

## 5. Phases

Order: 0 alongside everything; 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8; 9 after 4 (online seller after 5; it may run
alongside 6 to 8); 10 after 9. Phase 6 needs 2a. Phase 7 needs 5 and 6. Phase 8 needs 5.

### Phase 0: Housekeeping (owner actions)
- Merge `feature/daraz-pos-scanner-business-plan` into `main`.
- Start the Daraz developer registration and Meta business verification and app setup. Both depend on outside
  review, so waiting until phases 7 and 8 would stall them.

### Phase 1: Right menu for every business
Task plan: `../plans/2026-11-30-phase1-business-type-menu.md`.
- Move existing businesses with a recognised type to `packs` mode with a preview-first script; uncertain types
  go to a review list. Reverses "existing businesses keep identical features" (ADR-013).
- Filter legacy tenants by type too, without adding any plan limit, in menu and API.
- Screens that already hold data stay on.
- Settings → "More features" to switch optional modules on or off.
- Add the hardware shop type; set the first types' default modules.
- Show only core menu items until permissions are known.

**Done when:** each first type sees exactly its module list; no screen with data disappears.

### Phase 2: Product foundation (all types)
- **2a Variants that sell:** variant chosen and stored in purchase, POS, sales, returns, stock, transfers,
  Bazaar checkout and reports.
- **2b Batch stock:** batches move from JSON to a table; purchases add to a batch; sales take the earliest
  expiry first (staff may override); expired batches cannot be sold. Existing JSON batches are copied over and
  any difference from product stock is reported, not silently corrected.
- **2c Units:** a base unit and optional other units with a factor and price (box → strip → tablet,
  coil → metre, carton → piece). Stock is kept in the base unit.

**Done when:** for a variant, a batched item and a multi-unit item, purchase → sale → return leaves stock
correct.

### Phase 3: Dashboard engine and profiles
- Profile format, validation and tests; every taxonomy type assigned to a group, or marked "no dashboard".
  Old business types without a matching taxonomy type use their sub-industry's default group.
- The ERP builds menu, words, home screen, quick actions, forms, lists, reports, settings sections and receipts
  from the profile (a registry of screens and cards; no type names in code).
- Education and farming types are hidden at sign-up; a business already registered with one keeps the core
  screens (planner). Types are hidden one by one, because farm-serving shops share those sub-industries.
- Profile applied at business setup; existing businesses are offered "add suggested categories and units".

**Done when:** a test profile changes every part in §3 without a code change; every type resolves to a group.

### Phase 4: The first three group dashboards
Shop counter, medicine and medical supply, device and equipment sales. Each group is shown to the owner screen
by screen and approved before it is built. Real data only.

| Group | Menu | Home screen | Main action |
|---|---|---|---|
| Shop counter | Products, counter sale, stock, purchase, dues | Today's sales, fast movers, low stock, dues | New bill |
| Medicine | Medicines, counter sale, batches and expiry, companies, dues | Today's sales, expiring soon, short medicines, company payables | New bill |
| Device sales | Models, serial / IMEI stock, counter sale, warranty, dues | Today's sales, top models, serial stock, warranty claims | New sale with serial |

Starting content for the first types (owner approved; electrical and hardware are in the shop counter group):

| | Pharmacy / medicine | Electronics | Electrical | Hardware | General store |
|---|---|---|---|---|---|
| Categories | Tablet, capsule, syrup, injection, ointment, baby care, devices | Mobile, TV, fridge, AC, computer, accessories | Cable, switch and socket, light, fan, breaker | Tools, fasteners, pipe and fitting, paint, sanitary, lock | Rice and grains, oil and spice, snacks, drinks, toiletries, household |
| Variations | Usually none (each strength its own product) | Colour, storage, RAM, screen size | Wire size, wattage, colour | Size, material, colour | Pack size or weight |
| Extra fields | Generic name, strength, dosage form, company, prescription needed | Brand, model, warranty, serial / IMEI needed | Brand, rating, warranty | Brand, grade | Brand |
| Units | Tablet, strip, box, bottle | Piece, set | Piece, metre, coil, box | Piece, kg, foot, litre, bundle, box | Piece, kg, gram, litre, dozen, carton |
| Tracking | Batch and expiry required | Serial and warranty | Warranty optional | None | Expiry optional |
| Modules besides core | POS, warehouse, batch and expiry | POS, warehouse, warranty and repair | POS, warehouse, warranty and repair | POS, warehouse | POS, warehouse, promotions, online orders |

Medicine wholesalers also get wholesale price and optional distribution. Farm-serving shops are in the shop
counter group; their categories and units are written with that group (feed and fertilizer by bag and kg,
veterinary medicine with batch and expiry offered as an extra module).

**Done when:** a new business of each first type, and of each farm-serving shop type, can add and sell a typical
product with no manual setup, on a dashboard the owner approved.

### Phase 5: One Orders tab
- `sales.orders` is the single order store. Channels: shop (`pos`, `store`, `mobile`), `website`,
  `grameenbazaar`, `daraz`, `facebook` (includes Messenger), `whatsapp`, `instagram`, `phone`.
- One status flow: draft → new → confirmed → packed → shipped → delivered, plus returned and cancelled.
- Move F-commerce orders in (copy, keep the old table read-only), items linked to catalog products so stock,
  dues and accounts follow. Items that match no product stay as drafts until linked.
- Channel and status filters, channel badge, courier and cash-on-delivery details, manual entry with a channel
  choice. Replaces the Online Channel page, Bazaar vendor orders and separate sales-order lists.
- Orders is a core screen for every type.

Detailed design must settle: when each channel reserves and reduces stock, and how counter sales and
quotations appear.

**Done when:** an order from every existing source appears once, filterable by channel, and moves stock once.

### Phase 6: Publishing from the Products page
- A per-product channel record: channel, status (not published, pending, live, rejected, paused), outside id,
  channel price.
- Channel labels and filter, publish or pause from a row, multi-select publish with a result per product.
- Remove the "Grameen Bazaar তালিকা" and "Daraz বিক্রয়" menu items. Seller verification, wallet and channel
  connection move to Settings → Sales channels.
- Grameen Bazaar first. The website label appears when a vendor website exists.

**Done when:** single and batch Bazaar publishing work from Products and the old menu items are gone.

### Phase 7: Daraz
Follow `2026-11-29-daraz-integration-design.md` phases 2 to 6, with listing from the Products page and orders in
the Orders tab. Batch publish needs a Daraz category and required attributes per product; incomplete products
are listed for completion.

**Done when:** the Daraz design's own gates, including the pilot vendor.

### Phase 8: AI order capture from WhatsApp and Messenger
Builds on `../plans/2026-11-29-social-commerce-whatsapp-messenger.md` and the AI gateway part of
`../plans/2026-11-29-agentic-ai-architecture.md`, with capture first:
1. Connect channels, receive messages, show the conversation.
2. The agent matches products and variants, collects name, phone and address, and creates a **draft** order in
   the Orders tab linked to the chat. Unsure items are flagged.
3. Staff confirm, edit or discard. Only confirmation reduces stock.
4. Later, optional: automatic replies about price and stock, confirmations and status.

Prices always come from the catalog. This replaces the older plan's "create pending order and deduct stock".
Migration numbers in the two older plans are placeholders.

**Done when:** test messages in Bangla, English and Banglish produce correct drafts; repeated messages create no
duplicates; accuracy on sample chats meets a bar agreed with the owner before launch.

### Phase 9: The other ready groups
Online seller, repair and service jobs, jewellery, wholesale and distribution, food service, appointments and
memberships. One group at a time, by demand, each approved screen by screen. Includes the missing extras listed
in §4.

**Done when:** every type in groups 1 to 9 has its approved dashboard.

### Phase 10: Groups needing new modules
Clinic and diagnostics; room booking; projects and professional services; manufacturing and processing;
property, rental and storage; transport and logistics. Each starts with the design of its module. Order by
demand; whether all six are wanted is still open.

### Separate project
Vendor's own website.

## 6. Constraints
Test first with the database mocked; additive, repeatable migrations; real-schema checks rolled back; owner
approval before any database change; no commits unless the owner asks; claim work in `docs/agent-worklog.md`.

## 7. Risks
- Phase 2 touches sales, stock and accounting everywhere; it is the largest of the early phases and the riskiest.
- Phase 3 reworks screens that other phases also change; its detailed design must list them.
- Existing batch JSON may disagree with stock.
- Daraz and Meta approvals can delay phases 7 and 8.
- AI accuracy on mixed-language messages is unproven; hence drafts and a measured bar.
- Phase 10 is much more work than all earlier groups together: six new modules.

## 8. Decisions

Confirmed by the owner on 2026-11-30:
1. Phase order of the first version: product foundation before the Orders tab.
2. Existing businesses lose unused menu items.
3. The first-type table (phase 4).
4. AI orders arrive as drafts.
5. Vendor website left out of this plan.
6. Whole dashboard tailored; similar businesses share one.
7. No dashboard for education or farming; farm-serving shops are needed.

Open:
- Whether all six new-module groups (phase 10) are wanted, and in what order.
- Hiding education and farming types at sign-up (planner's proposal).
- How to run the Phase 1 task plan.

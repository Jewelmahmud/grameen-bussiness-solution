# Daraz integration: sell on Daraz from Grameen Business

Status: **approved by the owner on 2026-11-29**, including the proposals in §8 (approach A, one SKU per listing first, paid plans only, books after a legal check, polling before webhooks). A pilot vendor is not named yet. **Phase 1 is built, not verified against Daraz; nothing is applied (migration 039) or deployed.** Phases 2 to 6 are not built.
Date: 2026-11-29.
Source: `open.daraz.com` documentation, all 99 API reference pages and 35 developer guide pages, read 2026-11-29. The developer agreement and data protection policy are among them; the notes on them here are a reading aid, not legal advice.

## 1. Goal

A vendor on Grameen Business connects their own Daraz seller account once, then lists products, keeps stock and price in step, and handles Daraz orders from the same system they use for their shop.

**Success:** a vendor lists a product without opening Seller Center, a Daraz order lowers shop stock by itself, a shop sale lowers Daraz stock by itself, and the vendor can pack, print the label and mark ready to ship from our screen.

**Not goals (first release):** buyer chat, reviews, vouchers, free shipping and combo promotions, Daraz Logistics (EPIS) as a courier, accepting or rejecting returns.

**Anti-goals:** overselling; stock or money changed twice by a repeated sync; one business seeing another's Daraz data; Daraz data appearing on Grameen Bazaar.

## 2. What the Daraz API allows

| Area | Available | Limits that matter |
|---|---|---|
| Connect | OAuth 2 per seller, access and refresh tokens | Refreshing does not extend the refresh token, so the vendor must reconnect when it ends |
| Categories | Tree, attributes per category, brands | Only leaf categories; mandatory attributes differ per category |
| Images | Upload a file, or let Daraz fetch a link | JPG or PNG only, **1 MB** at most, 8 per batch call |
| Products | Create, update, set images, deactivate, remove, QC status | Every product passes Daraz QC before it is live |
| Price and stock | One batch call | 50 SKUs at most, 20 advised |
| Orders | List by update time, items, cancel, invoice number | 100 per page |
| Fulfilment | Shipment providers, pack, shipping label, ready to ship, own-delivery results | 20 per call; an overall success can hide failed items |
| Returns | List, detail, history, reasons | **No call to accept or reject a return**; the vendor does that in Seller Center |
| Money | Transaction lines, payout statements | 500 lines per call, under 180 days per query |
| Webhooks | Trade order, return order, chat messages | Needs an **OV or EV** certificate (DV is refused); reply within 500 ms |

## 3. Gates before any vendor can use it

These come from Daraz and decide the timeline more than the code does.

1. **Developer account** with identity documents, reviewed by Daraz. The owner does this.
2. **App category "ERP System"** with a business reason and a data flow diagram. Guide says 1 to 2 working days. This category lets any Daraz seller authorise the app. Only one app per category.
3. **Test seller account** lent by Daraz, for development.
4. **Test traffic:** more than 1,000 calls a day at 95% success or better, for two weeks, before applying to go online.
5. **Sensitive data is masked by default:** price, stock, order details, buyer name and contact, finance. Unmasking needs a Daraz security review with a penetration test, **three attempts at most**.
6. **Hibernation:** an app not online 90 days after creation, or silent for 90 days, drops to 1 call a day. So create the app only when phase 1 is ready to connect.

### Obligations we take on (developer agreement, data protection policy)

| Obligation | What we do |
|---|---|
| Each user signs an agreement naming Daraz as third-party beneficiary | Daraz terms screen the vendor accepts before connecting; wording by a lawyer |
| Do not use Daraz content to benefit a competing service | **Never** copy Daraz listings, categories or brands into Grameen Bazaar. Data flows from us to Daraz; existing listings are only linked |
| Do not mix Daraz content with other content; keep it apart | Separate `daraz` tables and a separate Daraz screen. Daraz's own FAQ describes moving orders into an ERP, but **ask a lawyer or Daraz** whether posting delivered orders into the books is acceptable |
| No Daraz data outside production | Staging and development use only the Daraz test account |
| Encrypt data, delete it when no longer needed or on termination (14 days in one document, 30 in the other) | Encrypted tokens, a disconnect-and-delete job; use 14 days |
| Report a breach within 24 hours; keep security logs a year; yearly security assessment; two-factor remote access | Operations checklist before go-live |
| Cross-border transfer of personal data only as law allows | Check where the server and backups are; we store no buyer personal data |

## 4. Where our system stands

Reusable:
- One backend with tenant and business scoping and plan features (`plans/entitlements.js`).
- `inventory/stockLedger.js` for every stock change.
- `marketplace/marketplaceRules.js` `computeOnlineStock` (live stock minus buffer, or fixed).
- Product fields for price, online description, size and weight, images.
- Storage module and `sharp` for converting images.

Missing:
- **No background worker or job queue.** Token refresh, order polling and stock push need one.
- **No encryption of stored secrets.**
- `sales.orders.channel` does not allow `daraz` (migration 004 check).
- **Variants are only partly supported:** tables exist, but sale stock lookups read only the product without a variant, and `applyDelta` does not record the variant on the movement.
- Product images may be WebP or larger than 1 MB.
- Grameen Bazaar orders post no accounting entries, so marketplace accounting is new work.
- Bazaar checkout checks stock across all warehouses but deducts from the primary one. Daraz must use one chosen warehouse for both.

## 5. Approaches

| | How | Trade-off |
|---|---|---|
| **A. Module in the existing backend plus a worker process (recommended)** | `src/daraz/`, a Postgres job table, a second process from the same code | Fits the one-backend decision, uses the stock and books code directly. Daraz data must be kept apart by schema |
| B. Separate Daraz service | Own deployment and database, talks to the backend | Stronger data separation, but a second deployment, internal APIs and harder stock consistency |
| C. File export for Seller Center bulk upload | No API, no approval | Not one platform: no automatic stock or orders |

Owner's choice (2026-11-29): **A**.

## 6. Design (approach A)

### Parts
- `business-backend/src/daraz/`: `client` (signing, errors, retry, call log), `tokens` (encryption, refresh), rules as pure functions (listing validation, XML payload, stock quantity, order state changes), `jobs`.
- `business-backend/src/worker.js`: runs jobs from a Postgres table, locked with `FOR UPDATE SKIP LOCKED`; per-seller and app-wide rate limit with back-off.
- Routes `/api/v1/daraz/*` behind a new `daraz` feature, for the business owner only at first. `GET /status` and `DELETE /connection` are reachable without the plan (and while Daraz is switched off), so a vendor can always see and end the connection (added 2026-11-29 after the phase 1 review). Daraz returns the vendor to an ERP page, which completes the connection with a signed-in call; the single-use `state` is tied to the user and business. (Changed 2026-11-29 while planning: this replaces a public callback, so another person cannot attach their shop to a vendor's login link.)
- Disconnecting deletes the tokens and the connection at once; the call log, which holds no personal data, is kept.
- ERP screens in `business-frontend/src/daraz/`: Connect, Listings, Orders, Money.
- App key, app secret and token encryption key in the server environment only.

### Data (new `daraz` schema, migrations from 039)
`connections` (one per business, unique seller id, encrypted tokens, expiry times, warehouse, stock buffer, status), `categories`, `category_attributes`, `brands` (cache, refreshed daily), `category_map`, `listings` (product, item id, SKU id, seller SKU, QC state, last pushed price and quantity), `orders`, `order_lines`, `jobs`, `api_log` (no tokens or personal data).

Listings and order lines are keyed by SKU with an optional variant, so variants can be added without reshaping tables.

### Flows
- **Connect:** accept terms → Daraz login → return to the ERP → exchange the code (valid 30 minutes) → read seller profile → choose warehouse and buffer. Refresh before expiry; warn the vendor before the refresh token ends.
- **List:** pick product → pick Daraz leaf category (remembered per our category) → fill mandatory attributes, brand, package size and weight → convert images to JPG under 1 MB and upload → create → poll QC → show Daraz's reason if refused.
- **Link existing:** read the seller's Daraz products, match by seller SKU, confirm, link. No product is created from Daraz data.
- **Orders:** poll `/orders/get` by update time with an overlap window → upsert by order id → fetch lines → deduct stock once per line, including unpaid orders, because Daraz already holds that unit → restore on cancel. The order line shows no quantity field, so we assume one line is one unit and confirm on the test account.
- **Stock and price:** a stock or price change queues the SKU → batch of 20 → `quantity = max(0, available in the chosen warehouse − buffer)`. Before pushing, pull that seller's newest orders, otherwise an unseen order's unit is put back on sale. A daily comparison reports differences.
- **Fulfil:** shipment providers → pack → print label → ready to ship; results checked item by item.
- **Returns:** shown with a link to Seller Center; stock returns only when the vendor confirms the goods arrived.
- **Books:** delivered order creates a sale with channel `daraz` against a "Daraz receivable" account; fees from transaction lines post as marketplace expense; payout clears the receivable. Cancelled orders never reach the books.

Buyer names, phones and addresses are not stored. The shipping label comes from Daraz.

### Failure handling
Writes are safe to repeat (unique Daraz ids, stock deduction recorded per line). Before retrying a product creation, look it up by seller SKU. Rate-limit error 901 backs off. A dead token stops that seller's jobs and asks for reconnection. Failed jobs show on the vendor screen with Daraz's message.

## 7. Phases

Each phase is test-first with the database mocked, against a fake Daraz built from the documented responses, then checked on the test account.

| Phase | Delivers | Done when |
|---|---|---|
| 0. Registration (owner) | Developer account, ERP category, terms wording, domain and certificate decision | Category approved |
| 1. Foundation | Signed client, worker, token storage, connect and disconnect | Test seller connects; token refreshes by itself |
| 2. Listing | Category and brand cache, listing form, images, create, QC state, link existing | A product made here passes QC on the test account |
| 3. Orders and stock | Order import, stock both ways, price push, comparison report | A test order lowers stock once; a shop sale shows on Daraz; cancel restores |
| 4. Fulfilment | Pack, label, ready to ship, returns view | A test order reaches ready to ship from our screen |
| 5. Money | Transactions, payouts, accounting entries, per-order profit | A payout statement matches the books |
| 6. Go live | Two weeks of test traffic, security review and unmasking, apply online, one pilot vendor | One real vendor trading |
| Later | Webhooks, reviews, chat, promotions, variants if not in the first release | |

Orders and stock are one phase on purpose: pushing stock without importing orders oversells.

Vendors cannot use phases 1 to 5 until phase 6 passes.

## 8. Decisions for the owner

| # | Question | Proposal |
|---|---|---|
| 1 | Approach | A |
| 2 | Variants (size, colour) in the first release? | No: one SKU per Daraz listing first. Clothing and shoe vendors would need variants, which first means finishing variant support in sales and stock |
| 3 | Which plans get Daraz? | Paid plans only, not free Grameen Vendor |
| 4 | Delivered Daraz orders become sales in the books automatically? | Yes, after the legal check |
| 5 | Is there a pilot vendor already selling on Daraz? | Needed for phase 6; tells us whether linking existing listings comes first |
| 6 | Buy an OV certificate for webhooks? | Not yet; poll first |
| 7 | **Open.** What happens to the connection of a vendor whose plan lapsed? | Choose: stop refreshing its token, or delete the connection after 14 days. Today the worker keeps refreshing it |
| 8 | **Open.** An additional business may have no way to create a warehouse in the ERP | To be settled before stock sync (phase 3) |

Decisions 1 to 6 were approved on 2026-11-29; 7 and 8 were added after the phase 1 review. The status and
disconnect routes are reachable without the plan; the other Daraz routes need it.

## 9. To confirm on the test account

- Call limits (not published; they depend on the app category) and token lifetimes.
- `/orders/get` page size parameter is printed as `limt`.
- Remove product: the text speaks of seller SKUs, the parameter takes `SkuId_<item>_<sku>`.
- Product payloads are shown as XML; samples carry Lazada names and values, so verify each field against Daraz Bangladesh.
- Which fields stay masked before the security review.
- The "Set IP whitelist" guide page repeats the sensitive data page, so whitelisting rules are unknown.
- `/seller/get` response shape: the code assumes `data.seller_id`, `data.name` and `data.short_code`.
- Whether the token calls (`/auth/token/create`, `/auth/token/refresh`) accept `POST`.
- Whether a new refresh token makes the old one invalid.
- Which error code a wrong app secret produces during refresh. It must not mark sellers as needing reconnection.

## Appendix: protocol and calls used

- Base `https://api.daraz.com.bd/rest`. Authorise at `https://api.daraz.com.bd/oauth/authorize?response_type=code&force_auth=true&redirect_uri=…&client_id=…`.
- Every call: `app_key`, `timestamp` (ms, within 7200 s), `sign_method=sha256`, `sign`, and `access_token` where needed.
- Signature: sort all parameters except `sign` and binary ones by name, join name and value, put the API path in front, HMAC-SHA256 with the app secret, upper-case hex.
- Success is `code: "0"`; keep `request_id` from failures.
- Webhook check: `Authorization` header = hex HMAC-SHA256 of app key + raw body with the app secret. Retries every 30 minutes, up to 12.

| Phase | Calls |
|---|---|
| 1 | `/auth/token/create`, `/auth/token/refresh`, `/seller/get`, `/rc/warehouse/get` |
| 2 | `/category/tree/get`, `/category/attributes/get`, `/category/brands/query`, `/image/upload`, `/product/create`, `/product/update`, `/images/set`, `/product/qc/status/get`, `/products/get`, `/product/item/get`, `/product/deactivate`, `/product/remove` |
| 3 | `/orders/get`, `/order/get`, `/order/items/get`, `/orders/items/get`, `/product/price_quantity/update`, `/order/reverse/cancel/validate`, `/order/reverse/cancel/create` |
| 4 | `/order/shipment/providers/get`, `/order/fulfill/pack`, `/order/package/document/get`, `/order/package/rts`, `/order/package/repack`, `/order/package/sof/delivered`, `/order/package/sof/failed_delivery`, `/reverse/getreverseordersforseller`, `/order/reverse/return/detail/list` |
| 5 | `/finance/transaction/details/get`, `/finance/payout/status/get` |

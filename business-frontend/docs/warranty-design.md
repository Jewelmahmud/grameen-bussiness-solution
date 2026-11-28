# Warranty: design (S2)

Status: draft for owner approval, 2026-11-19.

## Why
A customer comes back to the counter with a faulty item. The shopkeeper must quickly find
**when it was sold** and **whether the company (manufacturer) warranty is still valid**, then
take the item in as a claim. Today the Warranty page is sample data and nothing records
warranties at sale time.

## Goals
- One search box: **invoice number, customer phone, serial number or IMEI**.
- Each result shows: product, sale date, invoice, customer, warranty type (company / shop),
  period, expiry date, and **Valid (N days left) / Expired (N days ago)**.
- Record a claim against a warranty and move it through its statuses.
- Warranty validity is fixed at the moment of sale (what the receipt says), not recalculated
  when a product's warranty setting changes later.

## Non-goals (for now)
- Desktop POS (WPF) serial capture. Comes with POS sync (S5–S7) using the same API fields.
- Printing warranty cards, sending to service centres, SMS reminders.
- Linking warranties to the customers table (customers are not linked to POS sales yet).

## Anti-goals
- A retried / duplicate POS upload must never create duplicate warranties.
- One tenant must never see another tenant's warranties (same isolation rules as catalog/sales).
- Products without warranty must sell exactly as today, with no extra POS step.

## Approach (owner picked option 2)
Considered:
1. Compute validity on the fly from sales plus a serials table. Rejected: old sales change when a
   product's period changes; claims have nothing stable to attach to.
2. **Create one `warranty.warranties` row per sold unit at sale time. Picked.** Fixed at sale,
   claims attach to it (the existing FK), and it's written in the sale transaction so
   idempotency covers it.
3. Search existing sales only. Rejected: no serial/IMEI search.

## Design

### Data (migration 005, additive and idempotent)
- `catalog.products`: add `requires_serial BOOLEAN DEFAULT false` ("needs serial/IMEI at sale").
  Existing `has_warranty`, `warranty_period` (months), `warranty_type` stay the source.
- `warranty.warranties`: add `serial_number VARCHAR(100)`, `imei VARCHAR(20)`,
  `customer_name VARCHAR(255)`, `customer_phone VARCHAR(30)`. Ensure `customer_uuid` exists
  (the local DB has it; `schema.sql` says `user_uuid`, so align `schema.sql` to `customer_uuid`).
  Indexes: `(tenant_uuid, serial_number)`, `(tenant_uuid, imei)`, `(tenant_uuid, customer_phone)`.
  Unique `(tenant_uuid, imei) WHERE imei IS NOT NULL`, since one IMEI cannot be sold twice
  while its warranty is active. *My call:* reject the sale with a clear message if the IMEI
  already has an active warranty.
- `warranty.claims`: no change.
- No backfill: `order_items.has_warranty` was never filled, so there is nothing to copy
  (local DB has 0 orders). *My call.*

### Sale time (`SaleModel` create, inside the existing transaction)
- For each line whose product has `has_warranty = true` and `warranty_period > 0`:
  - fill the line's `has_warranty`, `warranty_months`, `warranty_expiry_date`;
  - create **one warranty row per unit** (quantity 3 → 3 rows), `start_date` = order date,
    `expiry_date` = start + period months, `status` = `active`, `warranty_number` = generated
    and unique per tenant, customer name/phone copied from the sale's customer info.
- Items can carry `serials: [{ serial_number, imei }]`, one entry per unit, matched in order.
- If the product `requires_serial`, the sale is rejected (400) unless every unit has a serial
  or IMEI. IMEI is validated as 15 digits. *My call.*
- Duplicate `client_uuid` returns the existing sale before any of this runs, so no duplicate
  warranties.

### API (`/api/v1/warranty`, auth required, feature gate `serial_warranty`, tenant from server)
- `GET /warranty/lookup?q=…` searches warranties where invoice number = q, customer phone
  matches q (digits only, last 10–11 digits, so `+880 1712…` and `01712…` match),
  serial = q, or IMEI = q. Returns warranty rows with sale date, invoice, product name,
  validity (`valid`, `days_left`) computed against today.
- `GET /warranty` lists warranties (paged, filter by status / expiring soon).
- `GET /warranty/:uuid` returns one warranty with its claims.
- `POST /warranty/:uuid/claims` takes `{ issue_description, claim_type }` and creates a pending
  claim. Rejected if the warranty has expired, unless `override_expired: true` with a note
  (goodwill repair). *My call.*
- `GET /warranty/claims` lists claims (filter by status).
- `PATCH /warranty/claims/:uuid` changes status
  (`pending → approved → in_progress → completed`, or `→ rejected`), with resolution type
  (repair / replace / refund), resolution notes and cost.
- Errors are generic messages, never raw DB errors.

### Frontend
- **Product form:** "Needs serial/IMEI at sale" switch next to the existing warranty fields.
- **Web POS (`SalesPage` / `usePos`):** when a cart line's product `requires_serial`, ask for
  one serial/IMEI per unit before checkout. Collect the customer's phone when the cart has
  warranty items (optional, but prompted). Send `serials` with the line.
- **Warranty page** (behind `serial_warranty`):
  - top: one search box with a result card per unit: product, invoice, sale date, type,
    expiry, Valid/Expired chip, and an "Open claim" button;
  - tabs: **Claims** (the existing claims table, now on the API, with status actions) and
    **Warranties** (list, filter expiring soon).
  - Sample data is removed.

## Left to the builder
- Warranty / claim number formats (follow the `RET-` / `POS-` pattern).
- Exact MUI layout of the search result card.
- Paging sizes.

## Testing
Test-first throughout. Backend tests mock the DB (`noDb`, `fakeClient`). Real-SQL check of
the migration and lookup inside a rolled-back transaction. Running migration 005 on the local
DB needs owner approval first.

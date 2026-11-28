# Halkhata slice 1: customer dues (baki) — design

Date: 2026-11-21. Owner decisions taken the same day (all four "recommended" options).

## Problem (found in the survey)

- A credit (halkhata) sale is stored as **fully paid** (`paid_amount = total`) with **no customer**: `sales.orders` has no customer column (`user_uuid` is the cashier). The web POS has no credit option.
- `HalkhataModel` reads per-customer receivable accounts (`finance.customer_account_mapping`) that nothing creates; the books post credit sales to the single account 1100, and only for plans with `accounting`. Dokandar has `khata` but no `accounting`.
- `CustomerModel` writes `core.user_cache.uuid` / `full_name` (real columns: `user_uuid`, `first_name`, `last_name`) and `email` is `NOT NULL`, so creating a customer fails on a real DB. 0 customers locally.
- `HalkhataPage` (885 lines), `HalkhataInvitationPage`, `HalkhataSettingsPage` are mock data.

## Decisions (owner, 2026-11-21)

1. **Own dues ledger**, works on every plan with `khata`, independent of accounting. Plans with accounting also post to the books.
2. **Customers without email**: migration 008 makes `core.user_cache.email` nullable; a shop customer = generated id + name + phone. Fix `CustomerModel` to the real columns.
3. **Scope: dues first.** Events / invitations / settings in a later slice.
4. **Credit limit blocks**: a credit sale that would take the customer above their limit (> 0) is refused by the server.

## Data (migration 008, additive and idempotent)

- `core.user_cache.email` DROP NOT NULL.
- `sales.orders.customer_uuid UUID NULL` + index `(tenant_uuid, customer_uuid)`.
- `sales.tenant_customers.opening_due DECIMAL(15,2) DEFAULT 0`, `credit_limit DECIMAL(15,2) DEFAULT 0`: per shop (the `sales.customers` row is global across tenants, so its `opening_balance` / `credit_limit` cannot be per shop).

## Rules

- **Credit sale** (`payment_method` in `halkhata`, `credit`, `due`, `khata`): a customer is required and must be linked to this tenant; `paid_amount = 0`, `payment_status = 'unpaid'` (so `due_amount = total`). This slice: the whole sale is on credit (part payment at sale time = sell on credit, then collect).
- **Due of a customer** = `opening_due` + Σ `due_amount` of their non-cancelled orders − Σ refunds of approved returns on those orders − Σ collections. Computed on read, never stored.
- **Credit limit**: if `credit_limit > 0` and due + this sale > limit → 400 with the limit and the current due.
- **Collection**: `POST /api/v1/finance/halkhata/payment { customer_uuid, amount, method, payment_date?, transaction_id?, notes? }` → one transaction: lock the customer link, amount > 0 and ≤ due, `finance.payments` row (`payment_type 'received'`, `reference_type 'customer_due'`, `user_uuid` = customer, method via `ensurePaymentMethod`, `PAY-YYYYMM-####` under the advisory lock). Shows in the cash book as money in (already: payments that are not `paid` count as in).
- **Books** (only when the tenant has accounting): new posting rule `customer_collection` = Dr money account / Cr Receivable 1100, inside the same transaction. Credit sale already posts Dr 1100 / Cr Sales.
- Ownership: the customer must be linked to the tenant (`sales.tenant_customers`) for sales, collections and statements.

## API

- `GET /finance/halkhata?search=&min_due=` → `{ data: [{ customer_uuid, name, phone, customer_code, due, credit_limit, last_payment }], summary: { total_due, customer_count } }` (shape kept for the mobile app).
- `POST /finance/halkhata/payment` (above).
- `GET /finance/halkhata/customers/:id/statement?start_date&end_date` → opening due, lines (credit sale / return / collection) with running due, closing due.
- Customers: fix `GET/POST /customers` (existing routes) to the real schema; add `?phone=` lookup for the POS.

## UI

- Web POS: payment option "বাকি (হালখাতা)" → pick a customer by phone, or add one (name + phone); the server's limit message is shown.
- `HalkhataPage` rewritten on the API: total due, customers with due (search), collect payment dialog (capped at the due, method, reference), customer statement.

## Not in this slice

Halkhata events / invitations / settings pages; SMS reminders; part payment at sale time; editing a customer's opening due after collections exist; the old `customer_account_mapping` design (left unused).

# Due dates and payment terms (Phase 5, item 1): design

Date: 2026-11-26. Status: **approved by the owner 2026-11-26.** Plan: `../plans/2026-11-26-due-dates-payment-terms.md`.

## Intent
Every credit sale and purchase order can carry a date it should be paid by, so the owner sees
who is late: customers who owe the business, and suppliers the business owes. SMS reminders
(a later slice) will use the same dates.

## Today
- No due date or payment term exists in the database, backend or frontend.
- Ageing buckets count days from the sale / purchase date.
- Customer collections are not tied to a sale; ageing applies them to the oldest due first.
- Supplier payments and returns point at one purchase order, but ageing pools them per supplier.

## Approaches
| | How | Trade-off |
|---|---|---|
| **Terms per party (picked by the owner)** | "Rahim: 15 days"; the date fills in, changeable per sale | Terms set once per customer / supplier |
| Date on each sale | "When will you pay?" at the counter | Matches the khata habit; extra field every time, easy to skip |
| One shop-wide term | One setting | Nothing to type; everyone gets the same time |

## Rules
1. A term is a whole number of days, 0 to 365, per customer (per business) and per supplier.
   Empty = no term. 0 = due the same day.
2. Due date of a credit sale = the date the user gave, else sale date + the customer's term,
   else none. Same for a purchase order, counted from the purchase date. The server works this
   out, so an older desktop POS that sends nothing still gets the right date.
3. A given date must be a real date, not before the sale / purchase date (400 otherwise).
   Cash and other paid sales have no due date.
4. **Late** = unpaid and due date before the report date. Due today is not late.
5. **No due date is never late.** Existing sales, orders and opening dues get no date (no
   back-fill); reports show them as owed, not late.
6. Which charge is still unpaid, one rule for both sides: a payment or return tied to a sale /
   order reduces that one first; whatever is left over, and untied customer collections, reduce
   the oldest debt first (opening due, then by sale / purchase date).
7. A late customer is **not** blocked from new credit. The credit limit still blocks.

**One change to existing figures:** under rule 6, supplier ageing buckets can differ from
today's (a payment on a newer order now ages that order, not the oldest). Totals do not change.
Customer buckets change only where a return is on a newer sale than the oldest unpaid one.

## Data (migration 013, additive and idempotent)
- `sales.tenant_customers.payment_terms_days INTEGER NULL` (0..365)
- `purchasing.suppliers.payment_terms_days INTEGER NULL` (0..365)
- `sales.orders.due_date DATE NULL`
- `purchasing.purchase_orders.due_date DATE NULL`

It must be applied before the code is deployed. Applying it locally needs the owner's OK.

## API (existing routes, new fields)
- Customer and supplier create / update / read: `payment_terms_days` (empty clears it).
- POS sale and purchase order create: optional `due_date`; reads return it as text.
- Both ageing reports: per party `overdue` and `oldest_due_date`; totals `overdue`.
  The existing buckets stay (still counted by sale / purchase age).
- Customer and supplier statements: `due_date` on charge lines.

## Screens
- Contacts page and the halkhata "new customer" dialog: "বাকির মেয়াদ (দিন)".
- POS, when "বাকি (হালখাতা)" is picked: due date filled from the customer's term, changeable.
- New purchase dialog: due date filled from the supplier's term, changeable.
- Both ageing tabs: an "overdue" card, column, "only overdue" filter, and CSV columns.
- Statements and the purchase order detail show the due date.

## Also fixed here
A purchase order with no date is dated in UTC; use the Dhaka date.

## Not in this slice
SMS reminders; changing a due date after saving; blocking late customers; a late badge on the
main dues list; terms in CSV import / export; a shop-wide default term; write-offs and advances.

## Constraints
- Test first. Backend tests mock the database; new SQL also gets a rolled-back real-schema run
  (migration 013 inside the transaction), then a browser check.
- Gemini is working in parallel and holds `ErpApiService.js`, `InventoryDashboard.js` and the
  accounting / report / settings files. This design needs no change to them (the customer and
  supplier calls already pass fields through).
- Nothing is committed unless the owner asks.

## Left to the builder
Function names, where the pure date rules live, and exact layout on each screen.

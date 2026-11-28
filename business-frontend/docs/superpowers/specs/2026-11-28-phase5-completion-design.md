# Design: finishing Phase 5 (core gap fill)

Date: 2026-11-28 (Claude). Status: **waiting for the owner's approval; nothing here is built yet**,
except defect 1 in section 3.

## 1. Intent
The owner asked to finish Phase 5 of `industry-platform-plan.md` and chose **everything on the list**
(2026-11-28). Phase 6 starts afterwards in a new session, which also does the final verification and
the handoff documents.

**Goal:** a shop can run each Phase 5 flow from a screen, and every figure it shows (dues, supplier
balances, stock value, books) agrees with the documents.

**Non-goals:** Phase 6 and later; a public link to invoices; server-made PDF files; cloud file storage.
**Would count as failure:** a document that looks recorded but changes no money or stock it should; a
screen with sample data.

**Constraints:** `HANDOFF.md` §4 and `GEMINI.md` §4: test first; mocked database in tests; new SQL run
against the real schema in a rolled-back transaction; additive migrations (029+) applied locally; server
works out amounts; stock only through the stock ledger; Bangla first; no commits.

## 2. Approaches
| | Approach | Trade-off |
|---|---|---|
| A (picked) | Finish in slices: repair what exists, give it screens, then add the missing documents, then cross-cutting features | Each slice is usable; longest |
| B | Build all server work first, then all screens | Fewer context switches; nothing usable until late, and mismatches show late |
| C | Screens for existing server code only | Quick; rejected by the owner |

## 3. Defects found in the existing Phase 5 code
1. **Fixed:** quotations and proformas counted as customer dues, statement and ageing lines, and purchase
   history (real schema: a ৳100 quotation raised a due by ৳100).
2. A proforma accepts any product or customer id; it is not checked against the business.
3. Converting a quotation is not atomic: two requests can each create a sale.
4. A debit note is stored but changes neither what the supplier is owed nor the books.
5. Landed cost is stored but changes neither product cost nor the books.
6. The sales list shows proformas as sales.
7. The sales list reads a salesperson that the API never sends.

## 4. Slices, in build order
Each slice ends with tests, a rolled-back real-schema run, ESLint and a browser check.

### S1. Repair sales documents and give them screens
- Fix defects 2, 3, 6, 7. Conversion locks the quotation and creates the sale in one transaction.
- Sales page: **প্রোফর্মা** tab (list, new, print); **চালান ও আংশিক ডেলিভারি** on a sale (what is left,
  past challans, new challan, print).
- Salesperson: chosen from the business's staff in the POS and on documents; saved on the sale.

### S2. Sales orders
- A confirmed customer order, `SO-YYYYMM-####`, kept beside quotations in `sales.orders`
  (`sale_type 'sales_order'`, not a sale: no stock, dues or books). A quotation can become one.
- **Each delivery against an order creates a sale for exactly the delivered quantities** (stock leaves,
  money or due recorded, challan written, all in one transaction). The order shows open, partly
  delivered, delivered or cancelled.

### S3. Purchasing
- **Edit a purchase order:** only while pending with nothing received, paid or applied from an advance.
  Editing re-checks the approval rule and replaces any open request.
- **Debit note** (defect 4): reduces what is owed on its supplier (and order, when named) in balances,
  ageing and statement; books Dr Payable 2000 / Cr Inventory 1200; can be cancelled, which reverses it.
  Never more than is owed.
- **Landed cost** (defect 5): only after goods are received; it is money paid (method required), books
  Dr Inventory / Cr that money account, and raises the cost price of the order's products by the allocated
  amount spread over the stock now on hand.
- **Supplier bill:** the supplier's invoice number, date, due date and amount against an order, with a
  warning when it differs from the value received. A record for checking: what is owed still comes from
  the order, so nothing is counted twice.
- Screens: debit notes and bills tabs; landed cost and edit on the order; price history per product.

### S4. Approvals for expenses and supplier payments
- Two more kinds in the approval queue: `expense`, `supplier_payment`.
- A queued item is **not recorded anywhere** until approved (no cash book, books or balance change). The
  request keeps what was asked for; approving records it then, re-checking that it is still possible.

### S5. Company settings
- Per business: document number prefix, invoice header, footer and terms, weekly off days and holidays.
- **Branch numbering:** an invoice of a sale made at a non-main branch carries the branch code. Existing
  numbers do not change; counting stays per business, so numbers stay unique.
- Holidays and weekly off days are used by HR attendance and payroll working days. **Due dates are not
  moved.**

### S6. Invoice, export and formats
- A4 invoice and POS receipt use the business settings; **print / save as PDF** through the browser.
- **Share:** opens WhatsApp or SMS on the device with a text summary to the customer's number. No file or
  public link is sent.
- Print and CSV on the list screens that lack them.
- One formatter for money and dates that follows the chosen language (Bangla or English digits), used on
  the screens this design touches and on lists of money.

### S7. Notification centre and global search
- Header bell with **live** items worked out when asked: approvals waiting, low stock, overdue customer
  dues, supplier bills and orders due, expiring batches. Nothing is stored; there is no read/unread.
- Header search box on the existing search API; results open the right page.

### S8. Attachments
- PDF, JPG, PNG or WebP up to 5 MB on a purchase order, supplier bill, expense, sale, customer or
  supplier. Files on the server's disk outside the public folder (owner chose disk), listed in
  `core.attachments`, opened only through a logged-in route that checks tenant and business. The file's
  content is checked, not only its name. Delete removes the row and the file.

## 5. Left to the builder
Table and column names, route shapes, component layout, message wording, and splitting a slice into
smaller commits' worth of work. Role rights follow `auth/permissions.js`.

## 6. Handed to the Phase 6 session
- Three frontend tests still expect the online-channel pack to be "coming soon" (`PlanGate.test.js`,
  `industrySelector.test.js`); 14 older tests fail in `roles`, `auth`, `components`, `App`.
- Review of Gemini's Phase 7 packs (tests are thin; screens need a browser check).
- `HANDOFF.md` §5 and §6 entries for 2026-11-28; the final full verification.

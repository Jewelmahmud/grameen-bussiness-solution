# Design: advances, SMS reminders, halkhata slice 2, purchase documents, approval queue

Date: 2026-11-28 (Claude). Covers `industry-platform-plan.md` Phase 5 item 1 (rest, except write-offs),
item 5 slice 2 and item 8 slice 2. Write-offs are Gemini's (owner, 2026-11-28).
The owner asked to build these directly; the choices marked **(my call)** need the owner's review.

## 1. Advance payments
- **Customer advance** (my call): one running balance per customer, the way a halkhata works. An advance is a
  collection that may exceed the due (`advance: true`); a negative due means the shop holds the customer's money,
  and the next credit sale uses it up on its own. Books: Dr money account / Cr Receivable 1100 (no separate
  liability account).
- **Supplier advance**: money paid before goods. Payment row `reference_type 'supplier_advance'`.
  Books: Dr Supplier Advances 1150 / Cr money account. It is **applied** to a purchase order explicitly
  (`purchasing.advance_applications`): the order's paid amount rises, books Dr Payable 2000 / Cr 1150, and no
  money moves (the cash book is untouched). Never more than the advance left or than the order still owes.
  Supplier balances show the unapplied advance separately.

## 2. SMS reminders (MiMSMS)
- Real sending only, through `POST https://api.mimsms.com/api/V2/SMS` (`transactionType "T"`, one number per
  request). Success = `statusCode "200"` and `status "Success"`. Settings in backend `.env`:
  `MIMSMS_USERNAME`, `MIMSMS_API_KEY`, `MIMSMS_SENDER_NAME`. MiMSMS also needs the server IP whitelisted.
- Not configured → the API answers 503 with a readable message; the screen offers the phone's SMS app instead.
  Nothing is ever reported as sent that was not accepted by the gateway.
- Every attempt is logged (`core.sms_messages`). The plan's `sms_per_month` limit counts accepted messages.
- A customer gets at most one due reminder per Dhaka day (my call).

## 3. Halkhata slice 2
- A customer's **earlier due** is posted to the books (Dr 1100 / Cr Owner's Equity 3000) when the customer is
  added. Earlier dues that are not in the books yet are listed in Halkhata settings and posted only when the
  owner presses the button, once each (my call: a shop that already typed an opening balance on account 1100
  must not be counted twice without noticing).
- Events, invitations and settings become real, per business, on the dues ledger. An invitation stores the due
  at that moment; money taken at the event is a normal due collection (so the due, cash book and books move).
  Settings keep only what the app acts on: invitation message, reminder message, treat budget per customer.

## 4. Purchase requisitions and goods received notes
- Requisition: `REQ-YYYYMM-####`, `pending → approved | rejected | cancelled`, `approved → converted` (creates
  the purchase order in the same transaction).
- Every goods receipt writes a note `GRN-YYYYMM-####` (received date, supplier challan number, received and
  rejected quantities). Rejected goods never enter stock. Printable.

## 5. Approval queue
- Per business rules for `purchase_order` and `stock_adjustment`: on/off, amount threshold, and whether a
  manager may approve. Only the owner changes rules.
- The owner never needs approval. Anyone else at or above the threshold is queued; nobody approves their own
  request.
- Purchase order: created, but receiving, paying and hand-approval are refused while the request is open.
  Approve → order `approved`; reject → order `cancelled`.
- Stock adjustment: applying it files a request instead of changing stock; approving applies it. Value =
  Σ |counted − current| × cost price.

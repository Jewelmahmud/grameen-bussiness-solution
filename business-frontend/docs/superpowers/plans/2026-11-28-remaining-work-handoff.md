# Handoff: finish the 2026-11-28 request (Claude, written mid-task)

## The owner's request (2026-11-28, in their words)
"SSLCommerz sandbox credentials -- I will test it myself later on. **Remove all the fake data and use only
what is real.** Now go ahead and finish these three task:
1. Browser-check the due dates and payment terms work.
2. The rest of Phase 5 item 1: SMS reminders, write-offs, advance payments and halkhata slice 2.
3. Phase 5 item 5 slice 2 (goods received notes and purchase requisitions) and item 8 slice 2 (the approval
queue for purchases and stock adjustments)."

## The owner's answers (asked the same day)
- **Write-offs: leave them to Gemini.** Do not build them or edit `business-backend/tests/customer-writeoff.test.js`.
  Its 6 tests fail until Gemini finishes.
- **Local DB: yes**, apply new additive migrations (016+) to `dokan_db` after rolled-back real-schema checks pass.
- **Test login:** the owner started Docker and said to use the (local) database as needed.
- **SMS: MiMSMS** (https://apidoc.mimsms.com, API v2). Done as below.

Design for all of it: `../specs/2026-11-28-receivables-purchasing-approvals-design.md`. Follow it.

## Done
| Item | State |
|---|---|
| Due dates / payment terms browser check | Passed on Contacts, POS credit sale, ageing, statement, new purchase, purchase detail, supplier payables |
| Advance payments (customer + supplier) | Backend + screens, tests, real-schema check 16/16, migration 016 applied. **Screens not browser-checked** |
| SMS due reminders (MiMSMS) | Backend + `ReminderDialog`, tests, real-schema check 8/8, migration 017 applied. **Not browser-checked; no real SMS ever sent** (no credentials) |
| Halkhata slice 2 **backend** | Events, invitations, attendance, invitation SMS, settings, earlier dues to the books; old broken event code removed; tests, real-schema check 17/17, migration 018 applied |

Backend `npx jest --ci` after all of this: 1598 passing, 6 failing (all in Gemini's `customer-writeoff.test.js`).
Frontend: halkhata + purchasing suites passed at the time; **the full frontend suite has not been rerun** since the
baseline (562 passing, 14 old failures in 4 suites: `roles`, `auth`, `components`, `App`).

## To do, in order (test-first)
1. **Halkhata slice 2 screens.** `src/pages/HalkhataInvitationPage.js` and `HalkhataSettingsPage.js` (routed from
   `InventoryDashboard.js`) are still mock: rebuild them on the API in `src/halkhata/`, add the calls to
   `financeApi` (and a test that the default API has them). Routes under `/finance/halkhata`:
   `GET|POST /events`, `GET|PUT /events/:uuid` (status planned→active|completed|cancelled), `POST
   /events/:uuid/invitations {customer_uuids}` → `{invited, skipped}`, `POST /events/:uuid/send-sms` (503 without
   gateway, 403 without plan `sms`), `POST /invitations/:uuid/attend {amount?, method?, treat_received?, advance?}`,
   `GET|PUT /settings {invitation_message, reminder_message, treat_budget_per_customer}`, `GET /opening-dues` →
   `{accounting_enabled, customers, total_unposted, receivable_opening_balance}`, `POST /opening-dues/post`.
   On the settings page warn before posting when `receivable_opening_balance` is not 0 (double counting).
   Message placeholders: `{name} {business} {due} {date} {venue} {code}`.
2. **Purchase requisitions and goods received notes** (design §4, migration 019). Convert-to-order must be atomic
   with `PurchasingModel.createPurchaseOrder` (e.g. an `onCreated(client, po)` hook inside its transaction).
   `receiveGoods` writes the GRN in the same transaction; rejected quantities never enter stock.
3. **Approval queue** (design §5, migration 020). Gate: PO create (refuse an up-front `paid_amount` when queued),
   `receiveGoods`, `payPurchaseOrder`, `SupplierAdvanceModel.apply`, status PATCH to approved, and
   `InventoryModel.applyAdjustment` (`/apply` counts as `write` in `auth/permissions.js`, so staff can reach it).
   Check what `StockCountTab.js` does after apply. Note `TenantContext.sendError` turns an error without
   `statusCode` whose message contains "অনুমোদ" into 401: always set `statusCode`.
4. **Fake data sweep** (owner: remove all of it, use only what is real; build on real APIs or show an honest empty /
   not-available state). Known candidates, verify each: `TransactionHistory` (`mockTransactions`);
   `GeneralSettingsPage` save goes to localStorage only; POS route `/settings` renders `<div>POS Settings Page</div>`;
   `POSConfiguration`; notification badge "3" in the top bar; "গ্রামীণ ডেলিভারি" option in the POS payment dialog;
   a stock photo shown for a product (Test Phone X1); Contacts "মোট অর্ডার / মোট মূল্য" columns showing 0;
   প্রিন্ট / ডাউনলোড buttons in the purchase detail; storefront (`grameenbazaar/`) BazarList, BazarDetail,
   StoreDetail and Home sections. Search for mock / dummy / sample too. This means data shown by the apps; the
   owner did not ask to delete rows from the local database.
5. Full backend + frontend suites, ESLint on touched frontend files, browser check of every new screen, a HANDOFF.md
   §5 entry, move the worklog row to Done, update the memory note.

## How to work here
- Read `../../HANDOFF.md` §4 (rules) and `../../agent-worklog.md`. Claude's claim row of 2026-11-28 is still in
  Active: it is yours now. Gemini (Antigravity) is working in the same tree; make small targeted edits in shared
  files. **No commits.**
- Servers: port 3004 belongs to another project (grameenadmin). Another agent's backend (:3040, nodemon, reloads this
  code) and ERP (:3005) may be running: reuse them, or start `grameenbazar-3005` (added to `.claude/launch.json`;
  it moved to :3006). Login goes through the backend, so any localhost port works for login.
- Local auth is the Docker `auth_server` on **localhost**:5001 (127.0.0.1:5001 is a different server on this PC). If
  login fails, `docker restart auth_server` (it gives up if it starts before its database). Test vendor:
  `business-backend/test-account.local.json`.
- Real-schema check harness (rolled back, row counts verified):
  `C:\Users\getje\AppData\Local\Temp\claude\7cd3b7d2a9040827\3c875627-60fe-4a25-814d-ead39c0fc07c\scratchpad\harness.js`
  with examples `rs_advances.js`, `rs_sms.js`, `rs_halkhata.js` beside it (copy them; temp folder may be cleared).
  Same folder: `patch.py` (exact replace keeping CRLF). Long shell heredocs with Bengali or many quotes break in the
  Bash tool: write the script with the Write tool, then run it.
- Local DB: 18 migrations applied.
- Browser-check data left on the test vendor: customer "Due Check Karim" 01999000555 with credit sale
  POS-261128-38301 (৳15,000, IMEI 359999000112801, due 2026-12-05); Rahim's term 15 days; supplier term 30 days;
  PO-202611-0004 (৳120, pending).

## For the owner (report at the end)
- To send real SMS: put `MIMSMS_USERNAME`, `MIMSMS_API_KEY`, `MIMSMS_SENDER_NAME` in `business-backend/.env` and
  whitelist the server's IP and domain in the MiMSMS panel (Utility → Developer).
- My calls to review (design doc): customer advances net into the receivable (no separate liability account);
  one due reminder per customer per day; earlier dues are posted to the books only when the owner presses the button
  for existing customers.
- Gemini note left in the worklog: the cash book counts any non-`paid` payment row as money in, which would include a
  write-off row.

# Accounting survey (2026-11-20)

**Status:** slice 1 (ledger integrity) and slice 2 (default chart, automatic bookkeeping, opening balances) are DONE, see HANDOFF §5. Still open: reports on the ledger (incl. the broken P&L), frontend, reversing entries. Defects 1-7 and 10 below are fixed; 8, 9, 11-13 and everything under "Not built at all" are still open.

**Owner decisions (2026-11-20):** every new tenant gets a default chart of accounts: cash, bank, mobile banking, receivable, inventory, payable, sales, cost of goods sold, expense accounts. **Books start from the day this ships (option A): no back-fill of old sales/expenses;** tenants with earlier activity enter opening balances per account.

Method: read `AccountingModel` (891 lines), `ReportModel`, the routes and `AccountingPage`, then ran the model on the real local schema in a rolled-back transaction (local DB has 0 accounts, 0 journal entries, 0 ledger rows, and was left that way).

## What exists
- Backend: chart of accounts CRUD, journal entries (create draft, post to ledger, cancel draft), general ledger rows written on post, expenses/payments/methods, halkhata events. Reports: `ReportModel.getBalanceSheet`, `getProfitAndLoss`.
- Frontend: `AccountingPage` (967 lines) is a **journal-entry list on hard-coded mock entries**. There is no frontend API client for accounts, journals or ledger, no chart-of-accounts screen, no report screens.
- Nothing writes journal entries from business events: **sales, purchases, supplier payments and expenses do not touch the books** (only halkhata payments do). New tenants start with **no chart of accounts**.

## What works on the real schema
Create account, create entry (balanced), post (ledger rows + account balance), double-post refused (409), cancel posted refused (409), list/get, halkhata event create, listPayments.

## Defects found (all reproduced on the real schema)
Security / integrity
1. **Cross-tenant leak:** a journal line may use another tenant's `account_uuid`; the entry is created. Same for `parent_account_uuid` on account update. No ownership checks.
2. **Unbalanced entries can be stored:** lines with an invalid `account_uuid` are skipped silently (`continue`) but the totals still count them (stored 1 line, header says 50 = 50).
3. Negative amounts accepted (a "balanced" -100 / -100 entry); a line with both debit and credit accepted; entry date not validated.
4. **Posting does not re-check** the entry balances, that accounts are active or belong to the tenant.

Correctness
5. **Opening balance is ignored:** `createAccount` stores `opening_balance` but `current_balance` stays 0, so after posting 1000 and 300 a cash account with opening 500 shows 700 (should be 1200); ledger running balances start from 0 too.
6. Entry numbers use `_nextSeq` (a COUNT outside any lock), so duplicates are possible; same helper as the old expense bug.
7. `entry_date` / `event_date` come back as a JS Date, one day early for Bangladesh in JSON (`2026-11-19T23:00:00.000Z`), the same bug found on expenses.
8. No way to correct a posted entry (cancel only works on drafts): needs a reversing entry. No edit/delete of drafts.
9. Running balance is computed from the account's current balance at post time, so back-dated entries give a wrong ledger order.

Errors that leak the database
10. Duplicate account code: 500 with the raw constraint message. Deleting an account that has ledger rows: 500 with the FK message.

Reports
11. **`getProfitAndLoss` is broken on the real DB:** it reads `sales.order_items.cost_price` and `total_price`, which do not exist (columns are `unit_price, subtotal, total, ...`). COGS has to come from product cost instead.
12. `getBalanceSheet` takes debit-minus-credit from the ledger and then `Math.abs()` for liabilities/equity, ignores opening balances and never closes revenue/expense into equity, so it cannot balance honestly. P&L and balance sheet use different sources (orders vs ledger).
13. Generic `createPayment` needs a payment method uuid nobody has (the default-method helper in `src/finance/financeHelpers.js` fixes this).

## Not built at all
Default chart of accounts per tenant, automatic journal entries from sales / purchases / payments / expenses / returns, trial balance, account ledger (statement) view, frontend for any of it.

## Proposed order (test-first, each slice real-schema checked)
1. **Ledger integrity:** fix 1-4, 5, 6, 7, 10 (ownership, strict lines, opening balance, locked numbering, date text, clean 409s). Small pure rules module `src/finance/journalRules.js`.
2. **Default chart of accounts** per tenant (cash, bank, mobile banking, receivable, inventory, payable, sales, COGS, expenses...) created on onboarding / first use; **posting rules** that turn a sale, purchase, supplier payment, expense and sale refund into balanced entries inside the same transaction as the business event.
3. **Reports on the ledger:** trial balance, P&L, balance sheet from posted entries (replaces `ReportModel` versions); account statement.
4. **Frontend:** API client, chart of accounts, journal list/entry/post on real data, reports; retire the mock in `AccountingPage`.
5. Reversing entries for posted entries; back-dated ordering.

Owner decisions needed first: see the end of the session summary (accounting basis, which accounts to seed, whether existing sales/expenses are back-filled into the books).

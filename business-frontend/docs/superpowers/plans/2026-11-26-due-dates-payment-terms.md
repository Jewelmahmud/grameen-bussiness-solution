# Due Dates and Payment Terms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Credit sales and purchase orders carry a due date (from a per-party term, changeable), and the ageing screens show what is late.

**Architecture:** Pure date rules in a new `finance/paymentTerms.js`; the existing `finance/ageingRules.js` allocation learns targeted credits and overdue amounts; models store the term and due date; screens only mirror server rules.

**Tech Stack:** Express + PostgreSQL (Jest, supertest, `tests/helpers/fakeClient.js`); React + MUI (react-scripts test, Testing Library).

**Spec:** `business-frontend/docs/superpowers/specs/2026-11-26-due-dates-payment-terms-design.md` (approved 2026-11-26).

Paths below are relative to `business-backend/` (backend tasks) or `business-frontend/` (frontend tasks).

## Global Constraints

- A term is a whole number of days, `0` to `365`; empty = no term; `0` = due the same day.
- Due date = the date given, else sale / purchase date + the party's term, else none. A given date must be real and not before the sale / purchase date (400). Paid (non-credit) sales have no due date.
- Late = unpaid and due date **before** the report date. No due date is never late. No back-fill.
- A payment or return tied to a sale / order reduces that one first; the rest, and untied collections, reduce the oldest debt first (opening due, then sale / purchase date). Totals never change.
- A late customer is not blocked; only the credit limit blocks.
- Test first: watch each test fail for the right reason. Backend tests keep `jest.mock('../src/config/database', () => require('./helpers/noDb'))`.
- **No commits** (owner's rule): each task ends with a test run instead.
- **Do not edit Gemini's claimed files** (see `docs/agent-worklog.md`): `ErpApiService.js`, `InventoryDashboard.js`, accounting / report / settings files, `finance/financeData.js` (importing from it is fine).
- `DATE` columns returned to the client are cast `::text`. Error messages to users are in Bangla.
- Many source files are CRLF: keep each file's line endings.

## Review Focus

1. A return on an order that is already fully paid, or on an order missing from the report: the surplus reduces the oldest debt; the party total is unchanged (Task 2).
2. Editing a customer / supplier without touching the term keeps it; sending `''` or `null` clears it (Task 3).
3. A cash sale that carries a `due_date` stores none, and is not rejected (Task 4).
4. A POS or purchase form left open past midnight: an untouched due date is not sent, so the server computes it from the real sale date (Task 6).
5. Terms such as `15.5`, `-1`, `366`, `'abc'` are refused with 400, never rounded (Task 1).

---

### Task 1: Date rules and migration 013

**Files:** Create `src/finance/paymentTerms.js`, `schemas/migrations/013_payment_terms_due_dates.sql`; test `tests/payment-terms.test.js`.

**Interfaces:**
- Produces: `parseTermDays(value) → number | null | undefined` (`undefined` = absent; `''`/`null` → `null`; else integer 0..365 or throw `statusCode 400`).
- Produces: `resolveDueDate({ given, from, termDays }) → 'YYYY-MM-DD' | null` (`from` = sale / purchase date; empty `given` falls back to the term; throws 400).
- Consumes: `addDays` from `billing/billingRules`, `isRealDate` from `finance/expenseRules`.

- [ ] **Step 1: Write the failing test**

```js
const { parseTermDays, resolveDueDate } = require('../src/finance/paymentTerms');

it('reads a term', () => {
  expect(parseTermDays(undefined)).toBeUndefined();
  expect(parseTermDays('')).toBeNull();
  expect(parseTermDays(null)).toBeNull();
  expect(parseTermDays('15')).toBe(15);
  expect(parseTermDays(0)).toBe(0);
  expect(parseTermDays(365)).toBe(365);
});
it.each([15.5, -1, 366, 'abc', true, []])('refuses term %p', (v) => {
  expect(() => parseTermDays(v)).toThrow(expect.objectContaining({ statusCode: 400 }));
});
it('resolves a due date', () => {
  const from = '2026-02-20';
  expect(resolveDueDate({ from, termDays: 15 })).toBe('2026-03-07');
  expect(resolveDueDate({ from, termDays: 0 })).toBe(from);
  expect(resolveDueDate({ from, termDays: null })).toBeNull();
  expect(resolveDueDate({ from, given: '', termDays: 5 })).toBe('2026-02-25');
  expect(resolveDueDate({ from, given: '2026-02-20', termDays: 30 })).toBe('2026-02-20');
});
it.each(['2026-02-19', '2026-02-30', 'tomorrow'])('refuses due date %s', (given) => {
  expect(() => resolveDueDate({ from: '2026-02-20', given })).toThrow(expect.objectContaining({ statusCode: 400 }));
});
```

- [ ] **Step 2:** `npx jest --ci tests/payment-terms.test.js` → FAIL (cannot find module).
- [ ] **Step 3:** Implement both functions.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Write migration 013, additive and idempotent:
  - `sales.tenant_customers.payment_terms_days INTEGER`, `purchasing.suppliers.payment_terms_days INTEGER`, each with a named `CHECK (… BETWEEN 0 AND 365)`
  - `sales.orders.due_date DATE`, `purchasing.purchase_orders.due_date DATE`
- [ ] **Step 6:** Scratch script (session scratchpad): `BEGIN`, run the file twice, print the four columns from `information_schema.columns` and row counts of the four tables, `ROLLBACK`, show the columns are gone. Expected: both runs succeed, counts unchanged.
- [ ] **Step 7: Ask the owner to approve `npm run db:migrate` now.** Later tasks query the new columns, and the running local backend (also used by Gemini's checks) reloads on save, so customer, POS and purchase screens would fail without it. Do not start Task 3 until it is applied.

### Task 2: Allocation and overdue

**Files:** Modify `src/finance/ageingRules.js`; test `tests/ageing-rules.test.js`.

**Interfaces:**
- Produces: `computeFifoAgeing({ openingDue, openingDate, charges: [{ id?, date, dueDate?, amount }], credits: [{ chargeId, amount }], totalCredits, asOfDate })` → existing fields plus `overdue` (number) and `oldestDueDate` (earliest due date among late unpaid amounts, else `null`).
- Produces: `aggregateAgeingReport` totals include `overdue`.
- `credits` first reduce their own charge; surplus and unknown `chargeId`s join `totalCredits`.

- [ ] **Step 1: Failing tests** (add to the existing file)

```js
const two = [
  { id: 'a', date: '2026-09-01', dueDate: '2026-09-15', amount: 100 },
  { id: 'b', date: '2026-11-20', dueDate: '2026-11-25', amount: 200 },
];
const run = (extra) => computeFifoAgeing({ charges: two, asOfDate: '2026-11-26', ...extra });

it('a tied credit reduces its own charge first', () => {
  const r = run({ credits: [{ chargeId: 'b', amount: 200 }] });
  expect(r).toMatchObject({ total: 100, days_61_90: 100, current: 0, overdue: 100, oldestDueDate: '2026-09-15' });
});
it('surplus and unknown credits reduce the oldest debt; the total is unchanged', () => {
  expect(run({ credits: [{ chargeId: 'b', amount: 250 }] })).toMatchObject({ total: 50, days_61_90: 50 });
  expect(run({ credits: [{ chargeId: 'gone', amount: 100 }] })).toMatchObject({ total: 200, current: 200 });
});
it('due today is not late; no due date is never late', () => {
  expect(run({ asOfDate: '2026-11-25', totalCredits: 100 }).overdue).toBe(0);
  const r = computeFifoAgeing({ openingDue: 500, openingDate: '2026-01-01', charges: [{ date: '2026-01-02', amount: 10 }], asOfDate: '2026-11-26' });
  expect(r).toMatchObject({ total: 510, overdue: 0, oldestDueDate: null });
});
it('sums overdue in the report totals', () => {
  expect(aggregateAgeingReport([{ total: 5, overdue: 2 }, { total: 3, overdue: 1 }]).totals.overdue).toBe(3);
});
```

- [ ] **Step 2:** `npx jest --ci tests/ageing-rules.test.js` → new tests FAIL, old ones pass.
- [ ] **Step 3:** Implement; opening due stays first in the queue and never has a due date.
- [ ] **Step 4:** Same command → PASS.

### Task 3: Terms on customers and suppliers

**Files:** Modify `src/models/CustomerModel.js`, `src/models/PurchasingModel.js` (supplier list / create / update); test `tests/party-terms.test.js`.

**Interfaces:**
- Consumes: `parseTermDays`.
- Produces: customer and supplier rows carry `payment_terms_days` (`number | null`) in list, get, create and update; `createCustomer`, `updateCustomer`, `createSupplier`, `updateSupplier` accept it.

- [ ] **Step 1: Failing tests** (fake `SafeQuery.transaction` / `SafeQuery.execute` as `customer-dues-model.test.js` and `purchasing-stock.test.js` do). Assert:
  - `createCustomer(S, { name: 'রহিম', payment_terms_days: '15' })` → the `INSERT INTO sales.tenant_customers` params contain `15`; absent → `null`.
  - `updateCustomer(S, id, { payment_terms_days: '' })` → an `UPDATE sales.tenant_customers SET … payment_terms_days` with `null`; `updateCustomer(S, id, { credit_limit: 5 })` → no statement mentions `payment_terms_days =`.
  - `createSupplier(S, { name: 'x', phone: '01700000000', payment_terms_days: 30 })` → insert params contain `30`.
  - `updateSupplier(S, id, { payment_terms_days: null })` → SQL contains `payment_terms_days =`, params contain `null`.
  - `{ payment_terms_days: 366 }` → rejects `{ statusCode: 400 }` and nothing is written (all four methods).
  - The customer select and `listSuppliers` SQL contain `payment_terms_days`.
- [ ] **Step 2:** `npx jest --ci tests/party-terms.test.js` → FAIL.
- [ ] **Step 3:** Implement. In `updateCustomer` the term and the credit limit are separate, optional updates. In `updateSupplier` handle the term outside the string-sanitising `allowed` loop.
- [ ] **Step 4:** `npx jest --ci tests/party-terms.test.js tests/customer-business-scope.test.js tests/purchasing-business-scope.test.js` → PASS.

### Task 4: Due dates on sales and purchase orders

**Files:** Modify `src/models/SaleModel.js`, `src/models/CustomerDuesModel.js` (`lockedDue`), `src/controllers/saleController.js` (create and sync), `src/models/PurchasingModel.js` (create, list, get); test `tests/due-dates-model.test.js`.

**Interfaces:**
- Consumes: `resolveDueDate`.
- Produces: `lockedDue(...)` also returns `termDays`. `SaleModel.createOrder` accepts `dueDate`; controller maps `due_date || dueDate`. `createPurchaseOrder` reads `data.due_date`. Order and PO reads return `due_date` (and PO `purchase_date`) as text.

- [ ] **Step 1: Failing tests** (reuse the fake-client setups of `sale-model.test.js` and `purchasing-stock.test.js`; today = `todayInDhaka()`):
  - Credit sale, customer term 15, no `dueDate` → inserted `due_date` = `addDays(today, 15)`.
  - Credit sale with `dueDate: addDays(today, 3)` → that date; no term and no date → `null`.
  - Credit sale with `dueDate: addDays(today, -1)` → rejects 400, no order inserted.
  - **Cash** sale with `dueDate: addDays(today, -1)` → succeeds, stored `null`.
  - PO `{ purchase_date: '2026-11-01' }`, supplier term 30 → `due_date` `'2026-12-01'`; given `due_date: '2026-11-05'` wins; `'2026-10-31'` → 400, no insert.
  - PO without `purchase_date` → dated `todayInDhaka()` (set fake timers to `2026-11-25T20:00:00Z`, expect `'2026-11-26'`).
  - PO `purchase_date: '2026-02-30'` → 400.
  - Controller: `POST` POS sale body `due_date` reaches `createOrder` as `dueDate` (spy, in the style of `sales-api.test.js`); same for one sale in the sync batch.
  - `getPurchaseOrder`, `listPurchaseOrders`, order list and get SQL contain `due_date::text`.
- [ ] **Step 2:** `npx jest --ci tests/due-dates-model.test.js` → FAIL.
- [ ] **Step 3:** Implement. The PO's supplier ownership query selects `payment_terms_days` instead of `1`; resolve both dates before any write.
- [ ] **Step 4:** `npx jest --ci tests/due-dates-model.test.js tests/sale-model.test.js tests/saleSqlSyntax.test.js tests/saleWarranty.test.js tests/sales-api.test.js tests/purchasing-stock.test.js tests/purchasing-payments.test.js` → PASS.

### Task 5: Ageing reports and statements

**Files:** Modify `src/models/CustomerDuesModel.js` (`ageingReport`, `statement`), `src/models/PurchasingModel.js` (`listSupplierBalances`, `getSupplierStatement`), `src/sales/customerDues.js`, `src/finance/ageingRules.js` (`buildSupplierStatement`); test `tests/overdue-reports.test.js`.

**Interfaces:**
- Consumes: Task 2 signature.
- Produces: report items `{ …existing, overdue, oldest_due_date }`, `totals.overdue`; statement lines carry `due_date` **only** on charges that have one.

- [ ] **Step 1: Failing tests** (mock `SafeQuery.execute` by SQL pattern):
  - Customer: orders `a` (2026-09-01, due 2026-09-15, 100) and `b` (2026-11-20, due 2026-11-25, 200); a return of 200 on `b` → item `{ total: 100, overdue: 100, oldest_due_date: '2026-09-15' }`, `totals.overdue` 100. A collection of 100 instead of the return → `{ total: 200, overdue: 200, oldest_due_date: '2026-11-25' }`.
  - Supplier: POs `a` (…, 100) and `b` (…, 200) as above; a payment of 200 whose `po_uuid` is `b` → `{ total: 100, overdue: 100, oldest_due_date: '2026-09-15' }`.
  - Returns and payments queries group by the order / PO uuid and select it.
  - `buildDueStatement` and `buildSupplierStatement`: a charge event with `due_date` keeps it on its line; a line without one has no `due_date` key.
- [ ] **Step 2:** `npx jest --ci tests/overdue-reports.test.js` → FAIL.
- [ ] **Step 3:** Implement. Group returns by (party, order) and supplier payments by (party, PO) and pass them as `credits`; customer collections stay in `totalCredits`. Every `UNION ALL` branch selects `due_date` (`NULL::text` for non-charges).
- [ ] **Step 4:** `npx jest --ci` → whole backend suite passes (1362 before this work, plus new). A failure only in a file Gemini has claimed is reported, not fixed.

### Task 6: Entering terms and due dates (frontend)

**Files:** Create `src/halkhata/paymentTerms.js`; modify `src/halkhata/{halkhataData,CreditCustomerPicker,HalkhataPage}.js`, `src/pos/{posCheckout,usePos}.js`, `src/pages/inventory/{SalesPage,ContactsPage}.js`, `src/purchasing/{purchaseData,NewPurchaseDialog}.js`; tests `src/halkhata/__tests__/paymentTerms.test.js`, `src/pages/inventory/__tests__/ContactsPageTerms.test.js`.

**Interfaces:**
- Produces: `termProblem(value) → string | null`; `termValue(value) → number | null`; `defaultDueDate(termDays, today = todayInDhaka()) → 'YYYY-MM-DD' | ''`.
- `pickedCustomer` adds `termDays` (`number | null`). A user-edited date lives in `value.dueDate`; `usePos.submit` takes `creditDueDate`; `buildPosSalePayload({ …, creditDueDate })` and `buildPurchasePayload({ …, dueDate })` add `due_date` only when non-empty (POS: only for `halkhata`).
- `buildCustomerPayload({ …, termDays })` adds `payment_terms_days` only when filled.

- [ ] **Step 1: Failing tests:**
  - `defaultDueDate(15, '2026-02-20') === '2026-03-07'`; `(null, …) === ''`; `(0, '2026-11-26') === '2026-11-26'`. `termProblem('') === null`, `termProblem('15.5')` and `('366')` are strings.
  - Payload builders: untouched due date → no `due_date` key; edited → present; cash sale with `creditDueDate` → absent.
  - `CreditCustomerPicker` (fake api, customer with term 15): shows label `বাকি পরিশোধের তারিখ` with the default; picking calls `onChange` without `dueDate`; editing calls it with `dueDate`.
  - `NewPurchaseDialog`: choosing a supplier with term 30 shows the default under label `পরিশোধের তারিখ`; submit untouched → no `due_date`; edited → sent.
  - `HalkhataPage` new-customer dialog: field `বাকির মেয়াদ (দিন)` → `createCustomer` receives `payment_terms_days: 15`.
  - `ContactsPage` (module mock of `ErpApiService`): edit a supplier with term 30, the field shows 30; clear it and save → `updateSupplier` payload has `payment_terms_days: null`; add a customer with 7 → payload has `7`; `366` blocks saving.
- [ ] **Step 2:** `CI=true npx react-scripts test --watchAll=false paymentTerms ContactsPageTerms halkhata purchasing pos` → new tests FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS; `npx eslint` on touched files → 0 problems.

### Task 7: Showing what is late (frontend)

**Files:** Modify `src/halkhata/{ReceivableAgeingTab,HalkhataPage,halkhataData}.js`, `src/purchasing/{SupplierPayablesTab,SupplierStatementDialog}.js`, `src/pages/inventory/PurchasePage.js`; tests `src/halkhata/__tests__/receivableAgeing.test.js`, `src/purchasing/__tests__/supplierPayables.test.js`.

**Interfaces:** Consumes Task 5 response fields.

- [ ] **Step 1: Failing tests** (both tabs): a card `মেয়াদোত্তীর্ণ` (test ids `ageing-overdue`, `payables-overdue`) shows `totals.overdue`; a column of the same name per row; checkbox `শুধু মেয়াদোত্তীর্ণ` hides rows with `overdue: 0`; CSV export passes rows (filtered) with columns `overdue` and `oldest_due_date`. Both statements show a `পরিশোধের তারিখ` column with a line's `due_date`. PO detail shows `পরিশোধের তারিখ: ` and the date when `due_date` is set, nothing otherwise.
- [ ] **Step 2:** `CI=true npx react-scripts test --watchAll=false receivableAgeing supplierPayables purchasing halkhata` → FAIL.
- [ ] **Step 3:** Implement; cards keep the existing grid, filtering is client-side.
- [ ] **Step 4:** Same command → PASS; full frontend suite shows no failures beyond the 14 known ones in 4 old suites (or Gemini's in-progress files, reported); `npx eslint` → 0.

### Task 8: Real-schema check, browser check, records

**Files:** Modify `docs/HANDOFF.md`, `docs/agent-worklog.md`.

- [ ] **Step 1:** Rolled-back real-schema run (HANDOFF §3 pattern): set a term on a customer and a supplier, a credit sale and a PO with computed and given dates, a backdated pair to make one late, a return and a PO payment, both ageing reports and statements. Expected: late amounts as in Task 5; totals equal the dues list / supplier balances; row counts unchanged after rollback.
- [ ] **Step 2:** Browser as the test vendor (`grameenbazar-backend` + ERP frontend): set terms on Contacts, POS credit sale, new purchase, both ageing tabs, statements; no console errors or failed requests. Report the test data left behind.
- [ ] **Step 3:** HANDOFF: §3 migration 013, §5 slice entry with test counts, §6 item 5. Worklog: move the row to Done.

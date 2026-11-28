# Phase 1: Separate Businesses and Branches (backend) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. **No commit steps:** the owner commits (HANDOFF §4).

**Goal:** Each business of a tenant gets its own books, customer links (dues), suppliers, purchase orders, expenses, returns, warranties and employees, and has branches. Every request works on one active business.

**Architecture:**
- Models take a **scope** `{ tenantUuid, businessUuid }` where they took `tenantUuid` before.
- `TenantContext.resolveScope(req)` builds the scope. It reads `X-Business-Id`, checks the business belongs to the tenant, and otherwise falls back to the primary business.
- Migration 009 adds `business_uuid` to the per-tenant tables, backfills it with each tenant's primary business, makes it NOT NULL and moves the unique keys to (tenant, business, …).
- `business.branches` gets a main branch for every business.

**Tech Stack:** Node/Express, PostgreSQL, Jest + supertest (database mocked: `tests/helpers/noDb`, `fakeClient`).

**Spec:**
- `business-frontend/docs/industry-platform-plan.md` §5 Phase 1
- `business-frontend/docs/adr/decisions.md` ADR-011
- Working rules: `business-frontend/docs/HANDOFF.md` §4

**Frontend:** Gemini owns the business switcher and the `X-Business-Id` header (`docs/agent-worklog.md`). This plan only promises that header contract.

## Global Constraints
- **Test-first.** Backend tests never touch the real DB: `jest.mock('../src/config/database', () => require('./helpers/noDb'))`.
- **Migrations are additive and safe to re-run.** No `DROP TABLE` or `DROP COLUMN`. Dropping and recreating a *unique constraint* is allowed, but only inside `DO $$ … $$` blocks guarded by `pg_constraint` lookups. Apply locally only with the owner's OK.
- **Header:** `X-Business-Id`.
  - Malformed → 400 `অবৈধ ব্যবসা আইডি`.
  - Not this tenant's (or inactive) → 403 `এই ব্যবসায় আপনার প্রবেশাধিকার নেই`.
  - Absent → primary business: `is_primary DESC, created_at ASC`, active only.
  - Tenant with no business → 400 `কোনো সক্রিয় ব্যবসা পাওয়া যায়নি`.
- **Every query on a table in the Task 2 list filters by `tenant_uuid` AND `business_uuid`.** Every insert into one writes both.
- **Document numbers are counted per business.**
  - Advisory-lock key: `` `finance.${table}:${tenantUuid}:${businessUuid}` ``, with the same pattern for purchasing, sales returns, warranty and customers.
  - The count is `WHERE tenant_uuid=$1 AND business_uuid=$2`.
  - Number formats are unchanged (`JE-YYYYMM-####` etc.).
- **IMEI stays unique per tenant.** `uq_warranties_active_imei` is unchanged: one physical phone cannot have two active warranties.
- `sales.customers` (the person) stays global. Only the `sales.tenant_customers` link is per business.
- **Single-business tenants must get identical results.** Every existing test keeps passing after its call sites change from `tenantUuid` to a scope.
- **Out of scope:** the frontend; staff membership scope (Phase 2); halkhata events, invitations and settings tables (halkhata slice 2); HR attendance, leave and payroll beyond `hr.employees` (Phase 9 audit); logistics and notifications.

## Review Focus
1. **An id from business A used while business B is active.** Covers accounts in a journal entry, expense category, supplier, customer, warehouse and PO. Expected: 400/404, exactly like another tenant's id, never a silent cross-business write. Tests go in Tasks 4–8, one per model.
2. **A tenant with two businesses posting the first sale in business B.** Business B gets its own default chart and `JE-…-0001`, and business A's numbers and balances are untouched. Tests in Task 3 (bookkeeper) and Task 9 (isolation suite).
3. **The same customer phone in two businesses of one tenant.** Allowed: one link row per business, separate dues and credit limits. A second link in the same business is still a 409. Test in Task 5.
4. **A request with no `X-Business-Id` from an existing single-business client** (desktop POS, mobile app, old frontend). Expected: works exactly as before on the primary business. Tests in Task 1 and Task 9.
5. **A business that is inactive (`is_active=false`) sent in the header.** Expected: 403, and never used as the fallback primary. Test in Task 1.

---

### Task 1: Resolve the active business (scope) on every request

**Files:**
- Create: `business-backend/src/utils/businessScope.js`
- Modify: `business-backend/src/utils/tenantContext.js` (add `resolveScope`)
- Test: `business-backend/tests/business-scope.test.js`

**Interfaces:**
- Produces:
  - `TenantContext.resolveScope(req, { requireWrite = true } = {}) → Promise<{ tenantUuid: string, businessUuid: string }>`. It calls the existing `resolve`, then `resolveBusiness`.
  - `BusinessScope.resolveBusiness(tenantUuid, requested, db = pool) → Promise<string>`. `requested` is the value of the `x-business-id` header, or `req.body.business_uuid` / `req.query.business_uuid` when no header is sent (old clients). Errors carry `statusCode`.
  - `BusinessScope.assertScope(scope)` throws 500 `scope required` when either uuid is missing. Models call it first, so a forgotten business can never fall back to "all businesses".

- [ ] **Step 1: Write the failing tests** in `tests/business-scope.test.js`, with `pool.query` mocked. Cover each of these cases:
  - Header of the tenant's active business → returns it. The SQL has `tenant_uuid = $1 AND business_uuid = $2 AND is_active = true`.
  - Header of another tenant's business → 403 with the Global Constraints message.
  - Header of an inactive business → 403.
  - Malformed header `abc` → 400.
  - No header and body `business_uuid` → uses the body value, with the same checks.
  - No header → the primary business. The SQL orders by `is_primary DESC, created_at ASC` and filters `is_active = true`.
  - No business at all → 400.
  - `resolveScope` returns `{ tenantUuid, businessUuid }` and keeps `resolve`'s 401/403 behaviour.
  - `assertScope({ tenantUuid: 't' })` throws.
  - supertest against `createApp()`: an `OPTIONS` preflight asking for `x-business-id` gets it back in `Access-Control-Allow-Headers`.
- [ ] **Step 2:** Run `npx jest tests/business-scope.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement `businessScope.js` and `resolveScope`. Validate UUIDs with `SecurityUtils.isValidUUID`.
- [ ] **Step 4:** Run `npx jest tests/business-scope.test.js`. Expected: PASS. Then run `npx jest --ci`: 889 + new pass.

### Task 2: Migration 009: business on every per-tenant table, branches

**Files:**
- Create: `business-backend/schemas/migrations/009_business_separation.sql`
- Modify: `business-backend/schemas/sql/schema.sql` (same end state for fresh installs)
- Test: `business-backend/tests/migration009.test.js`

**Interfaces:**
- Produces:
  - `business_uuid UUID NOT NULL` on: `finance.chart_of_accounts`, `finance.journal_entries`, `finance.general_ledger`, `finance.payments`, `finance.expenses`, `finance.expense_categories`, `finance.payment_methods`, `sales.tenant_customers`, `purchasing.suppliers`, `purchasing.purchase_orders`, `purchasing.purchase_returns`, `sales.returns`, `warranty.warranties`, `warranty.claims`, `hr.employees`. Each gets an index `(tenant_uuid, business_uuid)`.
  - **Unique keys:**

    | Table | Old unique key | New unique key |
    |---|---|---|
    | `finance.chart_of_accounts` | `(tenant_uuid, account_code)` | `(tenant_uuid, business_uuid, account_code)` |
    | `finance.journal_entries` | `(tenant_uuid, entry_number)` | `(tenant_uuid, business_uuid, entry_number)` |
    | `finance.payments` | `(tenant_uuid, payment_number)` | `(tenant_uuid, business_uuid, payment_number)` |
    | `finance.expenses` | `(tenant_uuid, expense_number)` | `(tenant_uuid, business_uuid, expense_number)` |
    | `finance.expense_categories` | `(tenant_uuid, name)` | `(tenant_uuid, business_uuid, name)` |
    | `finance.payment_methods` | `(tenant_uuid, name)` | `(tenant_uuid, business_uuid, name)` |
    | `purchasing.suppliers` | `(tenant_uuid, phone)` | `(tenant_uuid, business_uuid, phone)` |
    | `purchasing.purchase_orders` | `(tenant_uuid, po_number)` | `(tenant_uuid, business_uuid, po_number)` |
    | `purchasing.purchase_returns` | `(tenant_uuid, return_number)` | `(tenant_uuid, business_uuid, return_number)` |
    | `sales.returns` | `(tenant_uuid, return_number)` | `(tenant_uuid, business_uuid, return_number)` |
    | `warranty.warranties` | `(tenant_uuid, warranty_number)` | `(tenant_uuid, business_uuid, warranty_number)` |
    | `warranty.claims` | `(tenant_uuid, claim_number)` | `(tenant_uuid, business_uuid, claim_number)` |
    | `hr.employees` | `(tenant_uuid, employee_code)` | `(tenant_uuid, business_uuid, employee_code)` |

  - **`sales.tenant_customers`:** primary key `(tenant_uuid, business_uuid, user_uuid)`.
  - **New table `business.branches`:** `branch_uuid` PK default `gen_random_uuid()`, `tenant_uuid`, `business_uuid` → `business.businesses`, `name`, `code`, `address`, `phone`, `is_main` bool, `is_active` bool, timestamps. Unique `(business_uuid, code)` and a partial unique index on `business_uuid` where `is_main`.
  - **`branch_uuid UUID NULL`** on `inventory.warehouses`, `sales.orders` and `sales.pos_sessions`.
- **Backfill order** (inside the file, one statement each):
  1. Create the main branch `MAIN` / "প্রধান শাখা" for every business that has none.
  2. Fill `business_uuid` on each table:
     - From its own natural parent where one exists:
       - `general_ledger` from its account
       - `journal_entries` from the first ledger row or else the primary business
       - `payments` with `reference_type 'purchase_order'` from the PO
       - `sales.returns` from the order
       - `warranties` from the order
       - `claims` from the warranty
       - `purchase_orders` from the warehouse's business
       - `purchase_returns` from the PO
       - `expenses` from the warehouse when set
     - Then everything still NULL from the tenant's primary business (same ordering as Task 1).
  3. `SET NOT NULL` (guarded: only when no NULL remains).
  4. Swap the unique keys. In a `DO` block, look up the old constraint by its column list in `pg_constraint`, drop it, and add the new named one if it is missing.
  5. Fill the warehouses' `branch_uuid` with their business's main branch.

- [ ] **Step 1: Write the failing tests** (`fs.readFileSync` of the SQL, like `migration006.test.js`):
  - Each of the 15 tables gets `ADD COLUMN IF NOT EXISTS business_uuid UUID`.
  - Each new unique key name appears (e.g. `uq_chart_of_accounts_business_code`).
  - `CREATE TABLE IF NOT EXISTS business.branches`.
  - The main-branch insert uses `WHERE NOT EXISTS`.
  - No `DROP TABLE` / `DROP COLUMN`.
  - Every `DROP CONSTRAINT` is inside a `DO $$` block.
  - `schema.sql` contains the same columns and keys, and no longer contains `UNIQUE(tenant_uuid, account_code)`.
- [ ] **Step 2:** Run `npx jest tests/migration009.test.js`. Expected: FAIL (file missing).
- [ ] **Step 3:** Write the migration and the `schema.sql` edits.
- [ ] **Step 4:** Run `npx jest tests/migration009.test.js tests/schemaViews.test.js tests/migrations.test.js`. Expected: PASS.
- [ ] **Step 5: Real-schema check**, in a rolled-back transaction, without applying it (scratch script, HANDOFF §3):
  - Run the migration SQL twice (proves it can be re-run).
  - Print each table's NULL `business_uuid` count (expect 0).
  - Check that the test vendor's ledger rows got the same business as their accounts.
  - Check row counts before and after are equal.
  - Roll back.
  - **Ask the owner** before applying it to the local DB.

### Task 3: Finance helpers, default chart, ledger and bookkeeper take a scope

**Files:**
- Modify: `business-backend/src/finance/financeHelpers.js`, `src/finance/defaultChart.js`, `src/finance/ledger.js`, `src/finance/bookkeeper.js`
- Test: update `tests/bookkeeper.test.js`, `tests/defaultChart.test.js`; add cases to them

**Interfaces:**
- Consumes: `BusinessScope.assertScope`
- Produces:
  - `nextFinanceNumber(client, scope, table, prefix)`
  - `ensurePaymentMethod(client, scope, method)` (`ON CONFLICT (tenant_uuid, business_uuid, name)`)
  - `ensureDefaultChart(client, scope)` (`ON CONFLICT (tenant_uuid, business_uuid, account_code)`)
  - `applyLinesToLedger(client, scope, …)` (rest unchanged)
  - `Bookkeeper.recordSale | recordSaleRefund | recordPurchaseReceipt | recordPurchaseReturn | recordSupplierPayment | recordExpense | recordCustomerCollection (client, scope, {...})`
  - `Bookkeeper.enabled(client, tenantUuid)` stays per tenant, because the plan is on the tenant.

- [ ] **Step 1: Write the failing tests:**
  - The advisory-lock key includes the business uuid.
  - The count SQL filters `business_uuid=$2`.
  - The default chart insert carries `business_uuid`.
  - `resolveAccounts` filters by business.
  - Business B's first posting seeds B's chart even when A's chart exists (the fake client returns A's accounts only for A's business uuid).
  - Every journal / ledger insert writes `business_uuid`.
  - Calling any of these with a bare tenant string throws `scope required`.
- [ ] **Step 2:** Run `npx jest tests/bookkeeper.test.js tests/defaultChart.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement. Call sites in models are updated in Tasks 4–7; until then keep them compiling by passing the scope they will have.
- [ ] **Step 4:** Run the same command. Expected: PASS.

### Task 4: Accounting, ledger reports, cash book and expenses per business

**Files:**
- Modify: `src/models/AccountingModel.js` (accounts, opening balance, journal, expense categories, expenses, payments), `src/models/LedgerReportModel.js`, `src/models/CashBookModel.js`, `src/controllers/accountingController.js` (and the finance routes' handlers that call these)
- Test: update `tests/accounting-ledger.test.js`, `accounting-opening.test.js`, `expenses-model.test.js`, `ledgerReports-api.test.js`, `cashBook-api.test.js`

**Interfaces:**
- Consumes: Task 1 `resolveScope`, Task 3 helpers.
- Produces: every public `AccountingModel` / `LedgerReportModel` / `CashBookModel` method takes `scope` as its first argument where it took `tenantUuid`. Controllers call `TenantContext.resolveScope(req, …)`.

- [ ] **Step 1: Write the failing tests:**
  - Each list/report SQL filters `business_uuid`.
  - A journal entry naming an account of business A while B is active → 400 (account not found among this business's active accounts).
  - An expense with a category or warehouse of business A while B is active → 400.
  - Cash book `load` filters `sales.orders.business_uuid`, `finance.payments.business_uuid`, `finance.expenses.business_uuid` and `sales.returns.business_uuid`.
  - API test: `X-Business-Id` of B makes the controller pass B's uuid to the model.
- [ ] **Step 2:** Run those five suites. Expected: FAIL.
- [ ] **Step 3:** Implement. Keep the `::text` date casts and the 23505/23503 → 409 mapping.
- [ ] **Step 4:** Run those five suites, then `npx jest --ci`. Expected: PASS.

### Task 5: Customer links and halkhata dues per business

**Files:**
- Modify: `src/models/CustomerModel.js`, `src/models/CustomerDuesModel.js`, `src/controllers/customerController.js`, `src/controllers/halkhataController.js`
- Test: update `tests/customer-dues-model.test.js`, `tests/customerDues.test.js`; add `tests/customer-business-scope.test.js`

**Interfaces:**
- Produces:
  - `CustomerModel.*(scope, …)` and `CustomerDuesModel.list | collect | statement | lockedDue (scope, …)`.
  - `dueExpression` joins orders on `o.business_uuid = tc.business_uuid` as well as tenant and customer.
  - Customer numbers `CUS-#####` are counted per business.

- [ ] **Step 1: Write the failing tests:**
  - Creating a customer whose phone already has a `sales.customers` row and a link in business A, while B is active → creates a second link (201), not a 409.
  - The same phone twice in B → 409.
  - The due SQL filters by business.
  - A collection for a customer linked only to A, sent while B is active → 404.
  - The insert writes `(tenant_uuid, business_uuid, user_uuid)` with `ON CONFLICT (tenant_uuid, business_uuid, user_uuid)`.
- [ ] **Step 2:** Run the three suites. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the three suites, then `npx jest --ci`. Expected: PASS.

### Task 6: Purchasing per business

**Files:**
- Modify: `src/models/PurchasingModel.js`, `src/controllers/purchasingController.js`
- Test: update `tests/purchasing-stock.test.js`, `tests/purchasing-payments.test.js`

**Interfaces:**
- Produces: `PurchasingModel.*(scope, …)`.
- `_warehouseBusiness` becomes a check: the warehouse must belong to `scope.businessUuid`, otherwise 400 `এই গুদাম এই ব্যবসার নয়`.

- [ ] **Step 1: Write the failing tests:**
  - Supplier, warehouse or product of business A on a PO in B → 400.
  - PO, return and payment numbers are counted per business (lock key and count SQL).
  - List SQL filters by business.
  - Receiving goods posts with B's scope.
- [ ] **Step 2:** Run both suites. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run both suites, then `npx jest --ci`. Expected: PASS.

### Task 7: Sales, returns, warranty, POS products and dashboard per business

**Files:**
- Modify: `src/models/SaleModel.js` (`createOrder` takes the scope's business and ignores `body.business_uuid` when it differs; `listOrders`, `getPosProductsWithStock`, `getPosProductByBarcode` and stock reads filtered by business), `src/models/ReturnModel.js`, `src/models/WarrantyModel.js`, `src/models/ReportModel.js` (`getDashboard`), `src/controllers/saleController.js`, `returnController.js`, `warrantyController.js`, `reportController.js`
- Test: update `tests/sale-model.test.js`, `sales-api.test.js`, `returns-model.test.js`, `returns-api.test.js`, `warrantyModel.test.js`, `warranty-api.test.js`, `reports-dashboard.test.js`, `posProductsWarranty.test.js`

**Interfaces:**
- Produces: these models take `scope`. `SaleModel.getPrimaryBusinessUuid` is no longer used for scoping (keep it only where Task 1 doesn't run, e.g. internal jobs).

- [ ] **Step 1: Write the failing tests:**
  - A POS sale with `X-Business-Id` B writes `business_uuid` B even when the body says A.
  - A product of business A in a sale for B → 400.
  - Return and warranty numbers are counted per business.
  - Warranty lookup by IMEI still finds a warranty in any business of the tenant (IMEI is per tenant), but list and claims are filtered by business.
  - Dashboard SQL filters by business.
- [ ] **Step 2:** Run the eight suites. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the eight suites, then `npx jest --ci`. Expected: PASS.

### Task 8: HR employees per business

**Files:**
- Modify: `src/models/HRModel.js` (departments stay per tenant; `listEmployees`, `getEmployee`, `_nextEmployeeCode`, `createEmployee`, `updateEmployee`, `deleteEmployee` per business), `src/controllers/hrController.js`
- Test: create `tests/hr-employees-scope.test.js`

- [ ] **Step 1: Write the failing tests:**
  - Employee list SQL filters by business.
  - Codes are counted per business.
  - Fetching business A's employee while B is active → 404.
- [ ] **Step 2:** Run `npx jest tests/hr-employees-scope.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same suite, then `npx jest --ci`. Expected: PASS.

### Task 9: Branches API, owner summary, two-business isolation suite

**Files:**
- Create: `src/models/BranchModel.js`, `src/routes/branchRoutes.js` (mounted at `/api/v1/branches`), `src/models/OwnerSummaryModel.js`, a route `GET /api/v1/businesses/summary` (owner only)
- Test: create `tests/branches-api.test.js`, `tests/owner-summary.test.js`, `tests/business-isolation.test.js`

**Interfaces:**
- **Branches** work in the active business:
  - `GET /api/v1/branches` → `{ items }`
  - `POST /api/v1/branches {name, code?, address?, phone?}` → 201. Codes are `BR-###` per business when absent; a duplicate code is a 409.
  - `PATCH /api/v1/branches/:id {name?, address?, phone?, is_active?}`. The main branch cannot be deactivated (400).
- **Owner summary:** `GET /api/v1/businesses/summary?start_date&end_date` → `{ businesses: [{ business_uuid, name, sales_total, cash_in, cash_out, total_due, net_profit }], totals }`.
  - Read-only. For the owner only (tenant role or platform admin; any later member role gets 403).
  - `net_profit` comes from `LedgerReportModel.profitAndLoss` per business when accounting is on; otherwise it is `null`.

- [ ] **Step 1: Write the failing tests:**
  - **Branches:**
    - CRUD, and branches of another business → 404.
    - The main branch can't be deactivated.
    - Routes are default-deny (add them to `routeList` expectations; not public).
  - **Summary:**
    - Totals equal the sum of the businesses.
    - A business of another tenant never appears.
  - **Isolation suite** (supertest, fake DB keyed by business):
    - For each of sale, expense, journal entry, supplier, PO, customer due and employee: created with `X-Business-Id` A, then not listed with `X-Business-Id` B.
    - A request without the header lands on the primary business.
- [ ] **Step 2:** Run the three new suites. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx jest --ci`. Expected: all suites pass. Record the count.

### Task 10: Real-schema run and hand-over
- [ ] **Step 1: Scratch script, rolled back** (HANDOFF §3 pattern):
  1. Apply 009 inside the transaction.
  2. Create a second business for the test vendor.
  3. Run through the models with scope B: sale, expense, supplier + PO + receive + pay, customer + credit sale + collection, return, journal entry.
  4. Print the trial balances of A and B (each balanced, B starting at its own `JE-…-0001`).
  5. Print A's figures before and after (unchanged).
  6. Print the owner summary (equal to the sum).
  7. Print row counts after rollback (unchanged).
- [ ] **Step 2:** Run `npx eslint` on the touched files.
- [ ] **Step 3:** Update HANDOFF §5 with a "Phase 1" entry (facts, files, tests, what is left). Move the Claude row in `docs/agent-worklog.md` to Done. Tell Gemini, via the log, whether the API shapes changed.
- [ ] **Step 4:** Ask the owner to approve applying migration 009 locally, then run `npm run db:migrate` and a browser check with Gemini's switcher.

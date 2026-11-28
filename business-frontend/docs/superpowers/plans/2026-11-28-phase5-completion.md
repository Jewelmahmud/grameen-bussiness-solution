# Phase 5 Completion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline, one session; the owner asked for
> this build in its own session). Steps use checkbox syntax.

**Goal:** every Phase 5 flow runs from a screen, and every figure agrees with the documents.

**Architecture:** extend the existing Express models and React screens slice by slice. Pure rules in
`src/<area>/*Rules.js`, SQL in models inside one transaction per document, screens in `business-frontend/src/<area>/`
with an injectable `api` prop.

**Tech Stack:** Express, `pg`, Jest + supertest (mocked DB), React + MUI, React Testing Library.

**Spec:** `../specs/2026-11-28-phase5-completion-design.md` (executors read both).

## Global Constraints
- Test first. Backend tests mock the database (`tests/helpers/noDb.js`, `fakeClient.js`); never a real one.
- New SQL also runs against local `dokan_db` in a transaction that is always rolled back.
- Migrations: next free number 029, additive and idempotent; apply locally only after the rolled-back check.
- No commit, stash, reset, checkout or clean. Plan steps therefore have no commit step.
- The server works out amounts. Stock only through `src/inventory/stockLedger.js`.
- Document numbers are counted inside the transaction under `pg_advisory_xact_lock`. `DATE` columns go out as `::text`.
- Every id from the client is checked against tenant and business. 23505 / 23503 become a Bangla 409.
- Bangla first in the UI. CRLF files keep CRLF; small targeted edits in shared files.
- Each slice ends with: `npx jest --ci` (backend), ERP tests, rolled-back real-schema run, ESLint on touched files,
  browser check on :3005 (backend :3040).
- Baseline: backend 136 suites / 1,718 passing; ERP 694 passing, 17 known failures (14 old, 3 handed to Phase 6).

## Review Focus
1. A non-sale document (quotation, proforma, sales order) reaching any sales, VAT, shift, due or profit figure: it must not count.
2. The same product on two lines of a delivery, or two requests at once: never more delivered, converted or paid than exists.
3. Splitting an order into deliveries: the sales created add up to the order total to the paisa.
4. A second business of the same tenant: document numbers must not collide on `(tenant_uuid, order_number)`.
5. A queued expense or payment that is no longer possible at approval time: nothing is recorded, the request stays pending, the reason is shown.

## Decisions taken while planning (builder's, design section 5)
- `sales.orders.sale_type`: `sales_order` joins `quotation`, `proforma` in `NON_SALE_TYPES`. A sales order's status is
  `pending` (open or partly delivered), `confirmed` (fully delivered) or `cancelled`; never `completed`.
- Sales document numbers are counted per tenant (highest suffix + 1), because `order_number` is unique per tenant.
- Salespeople offered: active staff members of the business plus its active HR employees.
- Branch of a sale = branch of its warehouse. Invoice number = `{prefix|POS}[-{branch code}]-YYMMDD-#####`.

---

## S1. Repair sales documents and give them screens

### Task 1.1: Non-sales stay out of every figure; sales list data (defects 6, 7)
**Files:** modify `sales/salesDocRules.js`, `models/{SaleModel,VatModel,PosSessionModel,ReportModel,ReturnModel}.js`;
test `tests/non-sale-documents.test.js`.
**Interfaces:** Produces `NON_SALE_TYPES = ['quotation','proforma','sales_order']`, `isSaleSql(alias?)` (empty alias =
bare column names).
- [ ] Tests: `isSaleSql('')` is `COALESCE(sale_type, 'pos') NOT IN ('quotation', 'proforma', 'sales_order')`;
  VAT summary, Z-report orders, dashboard recent sales, branch and profit reports, and `SaleModel.listOrders` contain it;
  `ReturnModel.create` refuses a non-sale order (400); `listOrders` selects `o.salesperson_name`.
- [ ] Run, see failures; replace each literal list with `isSaleSql`; run to pass.

### Task 1.2: Salesperson on sales and documents
**Files:** create `sales/salespersons.js`; modify `SaleModel.createOrder`, `SalesDocModel`, `saleController`,
`salesDocController`, `salesRoutes`; test `tests/salesperson.test.js`.
**Interfaces:** Produces `listSalespeople(scope) -> [{ uuid, name, kind: 'staff'|'employee' }]`,
`resolveSalesperson(client, scope, uuid) -> { uuid, name } | null` (unknown uuid: 400); `GET /sales/salespeople`;
`createOrder({ salespersonUuid })` writes `salesperson_uuid`, `salesperson_name`; POS body field `salesperson_uuid`.
- [ ] Tests: unknown id 400 and nothing inserted; known id stored with the database's name, not the client's.

### Task 1.3: Proforma checks and atomic conversion (defects 2, 3); delivery guards
**Files:** modify `SaleModel` (split `createOrderIn(client, params)` out of `createOrder`), `SalesDocModel`,
`salesDocRules.planPartialDelivery`; create `sales/documentNumber.js`; tests `tests/sales-documents-repair.test.js`.
**Interfaces:** Produces `SaleModel.createOrderIn(client, params)` (no BEGIN/COMMIT);
`nextSalesNumber(client, tenantUuid, prefix, month) -> 'PREFIX-YYYYMM-####'`;
`SalesDocModel.assertDocumentParties(client, scope, { items, customerUuid, warehouseUuid }) -> warehouseUuid` (404 each).
- [ ] Tests: proforma and quotation with a foreign product, customer or warehouse: 404, no insert. Conversion issues
  `BEGIN`, `SELECT ... FOR UPDATE`, creates the sale on the same client, marks the quotation, `COMMIT`; a second
  conversion (status not pending) 409; failure in the sale rolls everything back. Two delivery lines of one product are
  added before the remaining check; delivery on a non-sale or cancelled order 400.

### Task 1.4: Screens
**Files:** create `sales/{ProformaTab,SalesDocumentDialog,DeliveriesDialog,SalespersonSelect,salesDocData}.js`;
modify `pages/inventory/SalesListPage.js`, `pages/inventory/SalesPage.js` / `pos/{posCheckout,usePos}.js`,
`sales/QuotationsTab.js`, `services/ErpApiService.js` (`salesApi.listSalespeople`); test `sales/__tests__/salesScreens.test.js`.
**Interfaces:** Produces `<SalesDocumentDialog title open onClose onSave(payload) api catalog customers />` (customer,
salesperson, product lines with quantity and price, discount, note) used by quotations, proformas and sales orders;
`<DeliveriesDialog orderUuid open onClose api />`; `documentPrintOptions(doc)`.
- [ ] Tests: proforma tab lists, creates with two lines, prints; deliveries dialog shows ordered / delivered / left,
  saves a challan, prints one; sales list shows the salesperson and the item count; POS payload carries `salesperson_uuid`.

## S2. Sales orders

### Task 2.1: Rules and model
**Files:** create `sales/salesOrderRules.js`, `models/SalesOrderModel.js`, migration `029_sales_order_links.sql`
(`sales.orders.source_order_uuid UUID`, `sales.delivery_challans.sale_order_uuid UUID`, indexes);
modify `salesRoutes`, `salesDocController`, `SaleModel` (`sourceOrderUuid`); test `tests/sales-orders.test.js`.
**Interfaces:** Produces
`planOrderDelivery({ order, lines, delivered, requested }) -> { items:[{productId,quantity,unitPrice,discount}], discountAmount, taxAmount, total, complete }`
where `delivered = { byProduct, discount, tax }`; the delivery that completes the order takes the remaining line
discount, order discount and tax. `deliveryState(status, ordered, delivered) -> 'open'|'partial'|'delivered'|'cancelled'`.
Routes `GET/POST /sales/orders`, `GET /sales/orders/:uuid`, `POST /sales/orders/:uuid/deliveries`,
`POST /sales/orders/:uuid/cancel`, `POST /sales/quotations/:uuid/to-order`.
- [ ] Tests: three uneven deliveries of a discounted, taxed order sum to the order total exactly; over-delivery 400;
  delivery locks the order, creates the sale with `deductInventory: true` on the same client, writes the challan with
  `sale_order_uuid`, sets `confirmed` only when complete; cancelled or delivered order 409; credit without customer 400;
  creating an order touches no stock, ledger or journal table.

### Task 2.2: Screen
**Files:** create `sales/{SalesOrdersTab,OrderDeliveryDialog}.js`; modify `SalesListPage`, `QuotationsTab`
(`অর্ডারে রূপান্তর`), `ErpApiService`; test `sales/__tests__/salesOrders.test.js`.
- [ ] Tests: list with state chips; new order; deliver part (payment method, quantities); cancel.

## S3. Purchasing

### Task 3.1: Edit a purchase order
**Files:** modify `PurchasingModel` (`updatePurchaseOrder`), `purchaseRules` (`checkOrderEdit`), routes
(`PUT /purchasing/purchase-orders/:poUuid`), controller; test `tests/purchase-order-edit.test.js`.
**Interfaces:** `checkOrderEdit({ status, receivedAny, paidAny, advanceApplied, returned, debitNoted }) -> { ok, message }`;
`updatePurchaseOrder(scope, poUuid, data, userUuid, { actor })`.
- [ ] Tests: each blocker 400/409; totals recomputed by the server; open approval request closed `cancelled`, a new one
  filed when the rule needs it.

### Task 3.2: Debit notes change what is owed (defect 4)
**Files:** modify `PurchaseExtraModel`, `postingRules` (`debitNoteEntry`, Dr 2000 / Cr 1200), `bookkeeper`
(`recordDebitNote`, `reverseFor(referenceUuid)`), `PurchasingModel` (payable in list, detail, payment, balances,
statement, cancel), `SupplierAdvanceModel.apply`, `ageingRules.buildSupplierStatement`; routes
`POST /purchasing/debit-notes/:uuid/cancel`; test `tests/debit-notes.test.js`.
**Interfaces:** `payableOf(po, returned, debited = 0)`; `supplierOwed(client, scope, supplierUuid)`.
- [ ] Tests: amount above the order's payable or the supplier's total owed 400; journal lines; balances and statement
  subtract issued notes only; cancel posts the mirror entry and a second cancel 409; payment cannot exceed the reduced payable.

### Task 3.3: Landed cost changes stock value (defect 5)
**Files:** migration `030_purchase_bills_landed.sql` (`landed_costs.payment_uuid`, `.method`, `.allocation JSONB`;
`purchasing.supplier_bills`), modify `PurchaseExtraModel.addLandedCost`, `purchaseExtraRules` (`planCostRaise`),
`postingRules.landedCostEntry` (Dr 1200 / Cr money), `CashBookModel` kind `landed_cost`; test `tests/landed-cost.test.js`.
**Interfaces:** `planCostRaise(lines:[{product_uuid, quantity: received, unit_cost, on_hand, cost_price}], amount, method)
-> [{ product_uuid, allocated, new_cost }]`; products with no stock on hand take no share; none with stock: 400.
- [ ] Tests: not received 400; no method 400; payment row `paid` / `landed_cost`; product `cost_price` updated under
  `FOR UPDATE`; journal entry; allocation stored and returned.

### Task 3.4: Supplier bills
**Files:** create `models/SupplierBillModel.js`, `purchasing/billRules.js`; routes
`GET/POST /purchasing/bills`, `POST /purchasing/bills/:uuid/cancel`; test `tests/supplier-bills.test.js`.
**Interfaces:** `receivedValue(order, items) -> number` (fully received = order total);
`billCheck(receivedValue, billedTotal) -> { difference, matches }`.
- [ ] Tests: duplicate number for a supplier 409; warning figures; no finance, stock or supplier-balance write.

### Task 3.5: Screens
**Files:** create `purchasing/{DebitNotesTab,SupplierBillsTab,PriceHistoryTab,LandedCostPanel}.js`; extend
`NewPurchaseDialog` with `order` prop (edit mode); modify `PurchasePage`, `purchaseData`, `ErpApiService`;
test `purchasing/__tests__/purchaseExtras.test.js`.
- [ ] Tests per component: list, create, cancel, warning text, edit button only when allowed.

## S4. Approvals for expenses and supplier payments

### Task 4.1: Queue and apply
**Files:** migration `031_approval_payments.sql` (`approval_requests.payload JSONB`; widen both `kind` checks);
modify `queueRules.KINDS`, `ApprovalModel.decide`, `AccountingModel` (`createExpenseIn`, guard `updateExpense`),
`PurchasingModel` (`payOrderIn`), `SupplierAdvanceModel` (`createIn`); controllers pass `staffOptions(req)`;
test `tests/approval-payments.test.js`.
**Interfaces:** queued result `{ queued: true, approval: { approval_uuid, status } }` and nothing else written.
- [ ] Tests: staff at threshold writes only the request; owner writes directly; approve records with the requester as
  creator inside one transaction; failed re-check keeps it pending (rollback); reject records nothing; staff edit that
  raises an expense to the threshold 409.

### Task 4.2: Screens
**Files:** modify `approvals/{approvalData,ApprovalRulesForm}.js`, `finance/ExpenseDialog.js` / `ExpensesPage.js`,
`purchasing/{PayPurchaseDialog,SupplierAdvanceDialog}.js`; test `approvals/__tests__/paymentApprovals.test.js`.
- [ ] Tests: the two new rule rows; the queued notice instead of "saved".

## S5. Company settings

### Task 5.1: Settings, holidays, branch numbering, HR days
**Files:** migration `032_business_settings.sql` (`core.business_settings`, `hr.holidays`); create
`settings/businessSettingsRules.js`, `models/BusinessSettingsModel.js`, `routes/businessSettingsRoutes.js`
(`/api/v1/business-settings`, `/holidays`), `hr/workingDays.js`; modify `SaleModel` order number, `HRModel`
(`processPayroll`, `upsertAttendance`), `routes/index.js`; test `tests/business-settings.test.js`.
**Interfaces:** `planSettings(body)` (prefix `^[A-Z0-9]{1,8}$`, weekly off days 0-6, at most 6);
`invoiceNumber({ prefix, branchCode, day, random })`; `workingDaysOf({ year, month, weeklyOff, holidays }) -> { dates, count }`.
Read: any tenant user; write: owner.
- [ ] Tests: non-main branch code in the number, main branch none; payroll pay = base / working days x days present on
  working days, capped at base, and unchanged when nothing is configured; attendance on a holiday is saved as `holiday`.

### Task 5.2: Screen
**Files:** create `settings/InvoiceSettingsTab.js`; modify `BusinessSettingsPage`, `ErpApiService`;
test `settings/__tests__/invoiceSettings.test.js`.

## S6. Invoice, export and formats

### Task 6.1: One formatter
**Files:** create `utils/format.js`; test `utils/__tests__/format.test.js`.
**Interfaces:** `formatMoney(n)`, `formatNumber(n)`, `formatDate('YYYY-MM-DD')` (DD/MM/YYYY), digits follow
`localStorage.preferredLanguage` (`bn` default, `en`).

### Task 6.2: Invoice A4 / receipt / share
**Files:** create `sales/{invoiceHtml,shareInvoice,InvoiceDialog}.js`; modify `pos/thermalReceipt.js` and
`ThermalReceiptDialog` (business settings), `SalesListPage` (replace the sample invoice).
**Interfaces:** `buildInvoiceHtml(order, business, settings)`; `shareText(order, business)`;
`shareLinks(phone, text) -> { whatsapp, sms }` (`8801XXXXXXXXX`).
- [ ] Tests: header, footer, terms and business name from settings; no sample shop name; item lines from the order
  detail; HTML escaped; WhatsApp number normalised; no link or file in the text.

### Task 6.3: Print and CSV on list screens
**Files:** create `components/ListExportButtons.js`; add to list screens lacking them (sales, quotations, proformas,
sales orders, products, contacts, stock, returns, debit notes, bills, goods receipts, requisitions, attendance, payroll).
- [ ] Test the component; each screen passes columns and rows.

## S7. Notification centre and global search

### Task 7.1: Live notifications API
**Files:** create `notifications/alertRules.js`, `models/AlertModel.js`; routes `GET /api/v1/alerts`;
test `tests/alerts.test.js`.
**Interfaces:** `{ total, items: [{ type, count, title, path, samples: [string] }] }`, types `approvals`, `low_stock`,
`customer_overdue`, `supplier_due`, `expiring_batches`; each type only when the caller's role may read that module.
- [ ] Tests: zero counts left out; cashier sees no supplier or approval items; one failing source does not hide the rest.

### Task 7.2: Header bell and search
**Files:** create `notifications/{NotificationBell,HeaderSearch}.js`; modify `InventoryDashboard`, `ErpApiService`;
list pages read `?q=` / `?tab=` where results point; test `notifications/__tests__/header.test.js`.

## S8. Attachments

### Task 8.1: Server
**Files:** migration `033_attachments.sql` (`core.attachments`); create `attachments/attachmentRules.js`,
`models/AttachmentModel.js`, `routes/attachmentRoutes.js` (`GET/POST /api/v1/attachments`,
`GET /:uuid/file`, `DELETE /:uuid`), storage under `ATTACHMENTS_PATH` (default `business-backend/private_uploads`,
git-ignored, never under `/uploads`); test `tests/attachments.test.js`.
**Interfaces:** `sniffType(buffer) -> 'application/pdf'|'image/jpeg'|'image/png'|'image/webp'|null`; entities
`purchase_order, supplier_bill, expense, sale, customer, supplier`, each with its module permission.
- [ ] Tests: renamed executable refused by content; over 5 MB 400; another business's record 404; download needs login
  and the same tenant and business; delete removes row and file; stored name is a random uuid.

### Task 8.2: Panel
**Files:** create `attachments/AttachmentsPanel.js`; put it on the six records' dialogs; test.

## Close
- [ ] Full suites, ESLint, real-schema run, browser pass; worklog row to Done; start the Phase 6 session.

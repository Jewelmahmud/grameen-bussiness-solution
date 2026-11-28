/**
 * Bookkeeper: turns a business event (sale, refund, goods received, supplier payment, expense)
 * into a POSTED journal entry inside the event's own transaction, so the books and the event can
 * never disagree. Every method takes the caller's transaction client and never commits.
 *
 * Only tenants whose plan includes `accounting` get entries. Books start the day they get it:
 * there is no back-fill (owner decision 2026-11-20). If posting fails the event fails with it.
 */
const { entitlementsFromPlan, hasFeature } = require('../plans/entitlements');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { saleMethodType } = require('./cashBook');
const { ensureDefaultChart } = require('./defaultChart');
const { nextFinanceNumber } = require('./financeHelpers');
const { applyLinesToLedger } = require('./ledger');
const rules = require('./postingRules');
const { round2 } = require('../purchasing/purchaseRules');
const { assertScope } = require('../utils/businessScope');

const num = (v) => Number(v || 0);

/** Is accounting on for this tenant? Unknown tenant: no. No plan yet (legacy): yes. */
async function enabled(client, tenantUuid) {
  const res = await client.query(
    `SELECT t.plan_code, p.code, p.subscription_amount, p.features, p.limits
     FROM core.tenants t LEFT JOIN core.subscription_plans p ON p.code = t.plan_code
     WHERE t.tenant_uuid = $1`,
    [tenantUuid],
  );
  const row = res.rows[0];
  if (!row) return false;
  if (!row.plan_code || !row.code) return true;
  return hasFeature(entitlementsFromPlan(row), 'accounting');
}

async function resolveAccounts(client, scope, codes) {
  const { tenantUuid, businessUuid } = scope;
  const res = await client.query(
    `SELECT account_uuid, account_code, account_type FROM finance.chart_of_accounts WHERE tenant_uuid=$1 AND business_uuid=$2 AND account_code = ANY($3::text[])`,
    [tenantUuid, businessUuid, codes],
  );
  return Object.fromEntries(res.rows.map((r) => [r.account_code, r]));
}

async function resolveAccountsByUuid(client, scope, uuids) {
  if (!uuids.length) return {};
  const { tenantUuid, businessUuid } = scope;
  const res = await client.query(
    `SELECT account_uuid, account_code, account_type FROM finance.chart_of_accounts WHERE tenant_uuid=$1 AND business_uuid=$2 AND is_active=true AND account_uuid = ANY($3::uuid[])`,
    [tenantUuid, businessUuid, uuids],
  );
  return Object.fromEntries(res.rows.map((r) => [r.account_uuid, r]));
}

/** Post a planned entry (from postingRules). Returns the entry row, or null when there is nothing to post. */
async function post(client, scope, plan, { referenceUuid = null, userId = null } = {}) {
  if (!plan) return null;
  assertScope(scope);
  const { tenantUuid, businessUuid } = scope;
  const uuids = [...new Set(plan.lines.filter((l) => l.accountUuid).map((l) => l.accountUuid))];
  const codes = [...new Set(plan.lines.filter((l) => !l.accountUuid && l.code).map((l) => l.code))];

  const byUuid = await resolveAccountsByUuid(client, scope, uuids);
  const missingUuids = uuids.filter((id) => !byUuid[id]);
  if (missingUuids.length) {
    const err = new Error('নির্বাচিত হিসাব অ্যাকাউন্টটি পাওয়া যায়নি বা বন্ধ আছে');
    err.statusCode = 400;
    throw err;
  }

  let accounts = codes.length ? await resolveAccounts(client, scope, codes) : {};
  if (codes.some((c) => !accounts[c])) {
    await ensureDefaultChart(client, scope); // first posting for this business
    accounts = await resolveAccounts(client, scope, codes);
  }
  const missing = codes.filter((c) => !accounts[c]);
  if (missing.length) {
    const err = new Error(`হিসাবের অ্যাকাউন্ট পাওয়া যায়নি: ${missing.join(', ')}`);
    err.statusCode = 500;
    throw err;
  }

  const totalDebit = round2(plan.lines.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(plan.lines.reduce((s, l) => s + l.credit, 0));
  const entryNumber = await nextFinanceNumber(client, scope, 'journal_entries', 'JE');

  const values = [entryNumber, plan.date, plan.description, plan.referenceType, referenceUuid, plan.referenceNumber,
    totalDebit, totalCredit, userId];
  const header = await client.query(
    `INSERT INTO finance.journal_entries
       (tenant_uuid, business_uuid, entry_number, entry_date, description, reference_type, reference_uuid, reference_number,
        total_debit, total_credit, status, posted_at, posted_by_uuid, created_by_uuid)
     VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,'posted',CURRENT_TIMESTAMP,$11,$11)
     RETURNING entry_uuid, entry_number`,
    [tenantUuid, businessUuid, ...values],
  );
  const entry = header.rows[0];

  const rows = [];
  for (let i = 0; i < plan.lines.length; i++) {
    const l = plan.lines[i];
    const account = l.accountUuid ? byUuid[l.accountUuid] : accounts[l.code];
    // eslint-disable-next-line no-await-in-loop
    await client.query(
      `INSERT INTO finance.journal_entry_lines
         (entry_uuid, account_uuid, line_number, description, debit_amount, credit_amount)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [entry.entry_uuid, account.account_uuid, i + 1, plan.description, l.debit, l.credit],
    );
    rows.push({
      account_uuid: account.account_uuid, account_type: account.account_type,
      debit_amount: l.debit, credit_amount: l.credit, description: plan.description,
    });
  }
  rows.sort((a, b) => (a.account_uuid < b.account_uuid ? -1 : a.account_uuid > b.account_uuid ? 1 : 0));
  await applyLinesToLedger(client, { scope, entryUuid: entry.entry_uuid, date: plan.date, lines: rows });
  return entry;
}

/** Cost of the given product quantities at today's product cost. `items`: [{ product, quantity }] */
async function costOf(client, tenantUuid, items) {
  const ids = [...new Set(items.map((i) => i.product))];
  if (!ids.length) return 0;
  const res = await client.query(
    `SELECT product_uuid, cost_price FROM catalog.products WHERE tenant_uuid=$1 AND product_uuid = ANY($2::uuid[])`,
    [tenantUuid, ids],
  );
  const cost = Object.fromEntries(res.rows.map((r) => [r.product_uuid, num(r.cost_price)]));
  return round2(items.reduce((s, i) => s + num(i.quantity) * (cost[i.product] || 0), 0));
}

async function recordSale(client, scope, { order, items, paymentMethod, userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const cogs = await costOf(client, tenantUuid, items.map((i) => ({ product: i.productId, quantity: i.quantity })));
  const plan = rules.saleEntry({
    number: order.order_number,
    date: order.order_date,
    total: num(order.total_amount),
    tax: num(order.tax_amount),
    shipping: num(order.shipping_cost),
    methodType: saleMethodType(paymentMethod),
    cogs,
  });
  return post(client, scope, plan, { referenceUuid: order.order_uuid, userId });
}

async function recordSaleRefund(client, scope, { ret, items, userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const orderRes = await client.query(
    `SELECT payment_method FROM sales.orders WHERE tenant_uuid=$1 AND order_uuid=$2`,
    [tenantUuid, ret.order_uuid],
  );
  const cogsBack = await costOf(
    client, tenantUuid,
    items.filter((i) => i.condition !== 'damaged').map((i) => ({ product: i.product_uuid, quantity: i.quantity })),
  );
  const damagedCost = await costOf(
    client, tenantUuid,
    items.filter((i) => i.condition === 'damaged').map((i) => ({ product: i.product_uuid, quantity: i.quantity })),
  );
  const plan = rules.saleRefundEntry({
    number: ret.return_number, date: todayInDhaka(), amount: num(ret.refund_amount),
    methodType: saleMethodType(orderRes.rows[0] && orderRes.rows[0].payment_method), cogsBack, damagedCost,
  });
  return post(client, scope, plan, { referenceUuid: ret.return_uuid, userId });
}

async function recordPurchaseReceipt(client, scope, { po, received, userId = null, date = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const res = await client.query(
    `SELECT product_uuid, variant_uuid, unit_cost FROM purchasing.purchase_order_items WHERE po_uuid=$1`,
    [po.po_uuid],
  );
  const unitCost = (r) => res.rows.find((x) => x.product_uuid === r.product_uuid && (x.variant_uuid || null) === (r.variant_uuid || null));
  const value = round2(received.reduce((s, r) => s + num(r.quantity) * num((unitCost(r) || {}).unit_cost), 0));
  const plan = rules.purchaseReceiptEntry({ number: po.po_number, date: date || todayInDhaka(), value });
  return post(client, scope, plan, { referenceUuid: po.po_uuid, userId });
}

async function recordPurchaseReturn(client, scope, { ret, userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const plan = rules.purchaseReturnEntry({ number: ret.return_number, date: todayInDhaka(), value: num(ret.total_amount) });
  return post(client, scope, plan, { referenceUuid: ret.return_uuid, userId });
}

async function recordDebitNote(client, scope, { note, userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const plan = rules.debitNoteEntry({
    number: note.debit_note_number, date: note.debit_date || todayInDhaka(), value: num(note.amount),
  });
  return post(client, scope, plan, { referenceUuid: note.debit_note_uuid, userId });
}

/** Reverses a debit note's entry, if it ever had one (notes made before they were booked have none). */
async function reverseDebitNote(client, scope, { note, userId = null }) {
  const { tenantUuid, businessUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const booked = await client.query(
    `SELECT 1 FROM finance.journal_entries
     WHERE tenant_uuid = $1 AND business_uuid = $2 AND reference_type = 'debit_note' AND reference_uuid = $3 LIMIT 1`,
    [tenantUuid, businessUuid, note.debit_note_uuid],
  );
  if (!booked.rows.length) return null;
  const plan = rules.debitNoteCancelEntry({ number: note.debit_note_number, date: todayInDhaka(), value: num(note.amount) });
  return post(client, scope, plan, { referenceUuid: note.debit_note_uuid, userId });
}

async function recordLandedCost(client, scope, { paymentUuid, number, amount, method, date, userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const plan = rules.landedCostEntry({ number, date: date || todayInDhaka(), amount: num(amount), methodType: method });
  return post(client, scope, plan, { referenceUuid: paymentUuid, userId });
}

async function recordSupplierPayment(client, scope, { paymentUuid, number, amount, method, date, userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const plan = rules.supplierPaymentEntry({ number, date: date || todayInDhaka(), amount: num(amount), methodType: method });
  return post(client, scope, plan, { referenceUuid: paymentUuid, userId });
}

async function recordSupplierAdvance(client, scope, { paymentUuid, number, amount, method, date, userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const plan = rules.supplierAdvanceEntry({ number, date: date || todayInDhaka(), amount: num(amount), methodType: method });
  return post(client, scope, plan, { referenceUuid: paymentUuid, userId });
}

async function recordAdvanceApplication(client, scope, { applicationUuid, number, amount, date, userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const plan = rules.advanceApplicationEntry({ number, date: date || todayInDhaka(), amount: num(amount) });
  return post(client, scope, plan, { referenceUuid: applicationUuid, userId });
}

async function recordCustomerOpeningDue(client, scope, { customerUuid, name, amount, date, userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const plan = rules.customerOpeningDueEntry({ name, date: date || todayInDhaka(), amount: num(amount) });
  return post(client, scope, plan, { referenceUuid: customerUuid, userId });
}

async function recordExpense(client, scope, { expenseUuid, number, amount, method, date, accountUuid = null, userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const plan = rules.expenseEntry({ number, date: date || todayInDhaka(), amount: num(amount), methodType: method, accountUuid });
  return post(client, scope, plan, { referenceUuid: expenseUuid, userId });
}

async function recordCustomerCollection(client, scope, { paymentUuid, number, amount, method, date, userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const plan = rules.customerCollectionEntry({ number, date: date || todayInDhaka(), amount: num(amount), methodType: method });
  return post(client, scope, plan, { referenceUuid: paymentUuid, userId });
}

async function recordCustomerWriteOff(client, scope, { paymentUuid, number, amount, date, reason = '', userId = null }) {
  const { tenantUuid } = assertScope(scope);
  if (!(await enabled(client, tenantUuid))) return null;
  const plan = rules.customerWriteOffEntry({ number, date: date || todayInDhaka(), amount: num(amount), reason });
  return post(client, scope, plan, { referenceUuid: paymentUuid, userId });
}

module.exports = {
  recordDebitNote, reverseDebitNote, recordLandedCost, enabled, post, recordSale, recordSaleRefund, recordPurchaseReceipt, recordPurchaseReturn, recordSupplierPayment, recordExpense,
  recordCustomerCollection, recordCustomerWriteOff, recordSupplierAdvance, recordAdvanceApplication, recordCustomerOpeningDue,
};

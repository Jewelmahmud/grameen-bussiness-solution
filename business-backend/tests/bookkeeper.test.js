/**
 * Bookkeeper: turns a business event into a POSTED journal entry inside the event's own
 * transaction. Only tenants whose plan includes accounting get entries (books start the day they
 * get it: no back-fill).
 */
const Bookkeeper = require('../src/finance/bookkeeper');
const { ACCOUNT } = require('../src/finance/defaultChart');
const { fakeClient } = require('./helpers/fakeClient');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BIZ = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
const S = { tenantUuid: T, businessUuid: BIZ };
const U = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ORDER = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const P2 = 'cccccccc-cccc-4ccc-8ccc-000000000002';
const ACC_ID = (code) => `acc00000-0000-4000-8000-${String(code).padStart(12, '0')}`;
const TYPES = {
  1000: 'asset', 1010: 'asset', 1020: 'asset', 1100: 'asset', 1200: 'asset',
  2000: 'liability', 2100: 'liability', 3000: 'equity',
  4000: 'revenue', 4100: 'revenue',
  5000: 'expense', 5100: 'expense', 5150: 'expense', 5160: 'expense',
};

/** A fake database: plan row, whether the default chart exists, product costs, original order, PO items. */
const WITH_BOOKS = { plan_code: 'x', code: 'x', subscription_amount: '0', features: ['accounting'], limits: {} };
function db({ tenant = WITH_BOOKS, seeded = true, seedWorks = true,
  costs = [], order = { payment_method: 'cash' }, poItems = [] } = {}) {
  const state = { seeded };
  const client = fakeClient([
    [/^SELECT t\.plan_code, p\.code, p\.subscription_amount, p\.features, p\.limits FROM core\.tenants t LEFT JOIN core\.subscription_plans p/, tenant ? [tenant] : []],
    [/^SELECT account_uuid, account_code, account_type FROM finance\.chart_of_accounts WHERE tenant_uuid=\$1 AND business_uuid=\$2 AND account_code = ANY/,
      (p) => (state.seeded ? p[2].map((code) => ({ account_uuid: ACC_ID(code), account_code: code, account_type: TYPES[code] })) : [])],
    [/^INSERT INTO finance\.chart_of_accounts/, () => { if (seedWorks) state.seeded = true; return []; }],
    [/^SELECT product_uuid, cost_price FROM catalog\.products/, costs],
    [/^SELECT payment_method FROM sales\.orders/, order ? [order] : []],
    [/^SELECT product_uuid, variant_uuid, unit_cost FROM purchasing\.purchase_order_items/, poItems],
    [/^SELECT COUNT\(\*\) AS cnt FROM finance\.journal_entries/, [{ cnt: '4' }]],
    [/^INSERT INTO finance\.journal_entries/, (p) => [{ entry_uuid: ENTRY, entry_number: p[2] }]],
    [/^SELECT COALESCE\(current_balance, 0\) AS balance FROM finance\.chart_of_accounts/, [{ balance: '0.00' }]],
  ]);
  return client;
}
const ENTRY = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

const posted = (client) => ({
  header: client.find(/^INSERT INTO finance\.journal_entries/)[0],
  lines: client.find(/^INSERT INTO finance\.journal_entry_lines/),
  ledger: client.find(/^INSERT INTO finance\.general_ledger/),
  balances: client.find(/^UPDATE finance\.chart_of_accounts SET current_balance/),
});

describe('Bookkeeper.enabled', () => {
  it('is off when the tenant is unknown', async () => {
    expect(await Bookkeeper.enabled(db({ tenant: null }), T)).toBe(false);
  });

  it('a tenant with no plan is on the free plan, which keeps no books', async () => {
    const free = { plan_code: null, code: 'vendor_free', subscription_amount: '0', features: ['marketplace'], limits: {} };
    const client = db({ tenant: free });
    expect(await Bookkeeper.enabled(client, T)).toBe(false);
    expect(client.log[0].sql).toMatch(/ON p\.code = COALESCE\(t\.plan_code, 'vendor_free'\)/);
  });

  it('is off when there is no plan row to read', async () => {
    expect(await Bookkeeper.enabled(db({ tenant: { plan_code: 'gone', code: null } }), T)).toBe(false);
  });

  it('follows the plan: on only when the plan includes accounting', async () => {
    const plan = (features) => ({ plan_code: 'x', code: 'x', subscription_amount: '499', features: JSON.stringify(features), limits: '{}' });
    expect(await Bookkeeper.enabled(db({ tenant: plan(['pos', 'sales']) }), T)).toBe(false);
    expect(await Bookkeeper.enabled(db({ tenant: plan(['pos', 'accounting']) }), T)).toBe(true);
  });
});

describe('Bookkeeper.recordSale', () => {
  const sale = (over = {}) => ({
    order: { order_uuid: ORDER, order_number: 'POS-1', total_amount: '1000.00', order_date: '2026-11-20' },
    items: [{ productId: P1, quantity: 2 }],
    paymentMethod: 'cash', userId: U, ...over,
  });

  it('posts a sale as a posted entry: header, lines, ledger rows and balances in one go', async () => {
    const client = db({ costs: [{ product_uuid: P1, cost_price: '300.00' }] });
    const out = await Bookkeeper.recordSale(client, S, sale());
    const { header, lines, ledger, balances } = posted(client);

    expect(out.entry_number).toMatch(/^JE-\d{6}-0005$/);
    expect(header.sql).toMatch(/'posted'/);
    expect(header.params).toEqual(expect.arrayContaining([T, '2026-11-20', 'sale', ORDER, 'POS-1', 1600, 1600, U]));
    // Dr Cash 1000, Cr Sales 1000, Dr COGS 600 (2 x 300), Cr Inventory 600
    const byAccount = Object.fromEntries(lines.map((l) => [l.params[1], [l.params[4], l.params[5]]]));
    expect(byAccount[ACC_ID(ACCOUNT.CASH)]).toEqual([1000, 0]);
    expect(byAccount[ACC_ID(ACCOUNT.SALES)]).toEqual([0, 1000]);
    expect(byAccount[ACC_ID(ACCOUNT.COGS)]).toEqual([600, 0]);
    expect(byAccount[ACC_ID(ACCOUNT.INVENTORY)]).toEqual([0, 600]);
    expect(ledger).toHaveLength(4);
    expect(balances).toHaveLength(4);
    expect(client.sqls().some((s) => /^COMMIT/.test(s))).toBe(false); // the caller owns the transaction
  });

  it('numbers the entry under a per-business lock', async () => {
    const client = db();
    await Bookkeeper.recordSale(client, S, sale());
    const sqls = client.sqls();
    const lock = sqls.findIndex((s) => /pg_advisory_xact_lock/.test(s));
    expect(lock).toBeGreaterThan(-1);
    expect(sqls.findIndex((s) => /^INSERT INTO finance\.journal_entries/.test(s))).toBeGreaterThan(lock);
  });

  it('a credit (halkhata) sale posts to receivable, not cash', async () => {
    const client = db();
    await Bookkeeper.recordSale(client, S, sale({ paymentMethod: 'halkhata' }));
    const accounts = posted(client).lines.map((l) => l.params[1]);
    expect(accounts).toContain(ACC_ID(ACCOUNT.RECEIVABLE));
    expect(accounts).not.toContain(ACC_ID(ACCOUNT.CASH));
  });

  it('seeds the default chart when the tenant has none yet, then posts', async () => {
    const client = db({ seeded: false });
    await Bookkeeper.recordSale(client, S, sale());
    const sqls = client.sqls();
    expect(sqls.findIndex((s) => /^INSERT INTO finance\.chart_of_accounts/.test(s))).toBeGreaterThan(-1);
    expect(posted(client).lines.length).toBeGreaterThan(0);
  });

  it('does not touch the books at all when accounting is off', async () => {
    const client = db({ tenant: { plan_code: 'x', code: 'x', subscription_amount: '0', features: '["pos"]', limits: '{}' } });
    expect(await Bookkeeper.recordSale(client, S, sale())).toBeNull();
    expect(client.find(/finance\./).length).toBe(0);
  });

  it('GUARD: if the accounts cannot be found even after seeding, it fails (so the sale rolls back) and writes nothing', async () => {
    const client = db({ seeded: false, seedWorks: false });
    await expect(Bookkeeper.recordSale(client, S, sale())).rejects.toMatchObject({ statusCode: 500 });
    expect(client.find(/^INSERT INTO finance\.journal_entries/)).toHaveLength(0);
  });

  it('posts nothing for a zero-value sale', async () => {
    const client = db();
    expect(await Bookkeeper.recordSale(client, S, sale({ order: { order_uuid: ORDER, order_number: 'POS-2', total_amount: '0', order_date: '2026-11-20' } }))).toBeNull();
    expect(client.find(/^INSERT INTO finance\.journal_entries/)).toHaveLength(0);
  });
});

describe('Bookkeeper.recordSaleRefund', () => {
  const refund = (over = {}) => ({
    ret: { return_uuid: ORDER, return_number: 'RET-1', order_uuid: ORDER, refund_amount: '300.00' },
    items: [{ product_uuid: P1, quantity: '1', condition: 'good' }, { product_uuid: P2, quantity: '1', condition: 'damaged' }],
    userId: U, ...over,
  });

  it('refunds through the original sale\'s method, restocks undamaged goods and expenses damaged loss', async () => {
    const client = db({ order: { payment_method: 'bkash' }, costs: [{ product_uuid: P1, cost_price: '120.00' }, { product_uuid: P2, cost_price: '500.00' }] });
    await Bookkeeper.recordSaleRefund(client, S, refund());
    const byAccount = Object.fromEntries(posted(client).lines.map((l) => [l.params[1], [l.params[4], l.params[5]]]));
    expect(byAccount[ACC_ID(ACCOUNT.SALES)]).toEqual([300, 0]);
    expect(byAccount[ACC_ID(ACCOUNT.MOBILE)]).toEqual([0, 300]);
    expect(byAccount[ACC_ID(ACCOUNT.INVENTORY)]).toEqual([120, 0]);
    expect(byAccount[ACC_ID(ACCOUNT.DAMAGED_LOSS)]).toEqual([500, 0]);
    expect(byAccount[ACC_ID(ACCOUNT.COGS)]).toEqual([0, 620]);
  });
});

describe('purchases and payments', () => {
  it('goods received are valued at the order\'s unit cost', async () => {
    const client = db({ poItems: [{ product_uuid: P1, variant_uuid: null, unit_cost: '40.00' }, { product_uuid: P2, variant_uuid: null, unit_cost: '10.00' }] });
    await Bookkeeper.recordPurchaseReceipt(client, S, {
      po: { po_uuid: ORDER, po_number: 'PO-1' },
      received: [{ product_uuid: P1, variant_uuid: null, quantity: 5 }, { product_uuid: P2, variant_uuid: null, quantity: 3 }], userId: U,
    });
    const byAccount = Object.fromEntries(posted(client).lines.map((l) => [l.params[1], [l.params[4], l.params[5]]]));
    expect(byAccount[ACC_ID(ACCOUNT.INVENTORY)]).toEqual([230, 0]); // 5 x 40 + 3 x 10
    expect(byAccount[ACC_ID(ACCOUNT.PAYABLE)]).toEqual([0, 230]);
  });

  it('a purchase return uses the return\'s own value', async () => {
    const client = db();
    await Bookkeeper.recordPurchaseReturn(client, S, { ret: { return_uuid: ORDER, return_number: 'PR-1', total_amount: '90.00' }, userId: U });
    const byAccount = Object.fromEntries(posted(client).lines.map((l) => [l.params[1], [l.params[4], l.params[5]]]));
    expect(byAccount[ACC_ID(ACCOUNT.PAYABLE)]).toEqual([90, 0]);
    expect(byAccount[ACC_ID(ACCOUNT.INVENTORY)]).toEqual([0, 90]);
  });

  it('a supplier payment pays down payable from the method\'s account', async () => {
    const client = db();
    await Bookkeeper.recordSupplierPayment(client, S, { paymentUuid: ORDER, number: 'PAY-1', amount: 250, method: 'bank_transfer', date: '2026-11-20', userId: U });
    const byAccount = Object.fromEntries(posted(client).lines.map((l) => [l.params[1], [l.params[4], l.params[5]]]));
    expect(byAccount[ACC_ID(ACCOUNT.PAYABLE)]).toEqual([250, 0]);
    expect(byAccount[ACC_ID(ACCOUNT.BANK)]).toEqual([0, 250]);
  });

  it('an expense is general expense paid from the method\'s account', async () => {
    const client = db();
    await Bookkeeper.recordExpense(client, S, { expenseUuid: ORDER, number: 'EXP-1', amount: 75, method: 'mobile_banking', date: '2026-11-20', userId: U });
    const byAccount = Object.fromEntries(posted(client).lines.map((l) => [l.params[1], [l.params[4], l.params[5]]]));
    expect(byAccount[ACC_ID(ACCOUNT.EXPENSES)]).toEqual([75, 0]);
    expect(byAccount[ACC_ID(ACCOUNT.MOBILE)]).toEqual([0, 75]);
  });
});

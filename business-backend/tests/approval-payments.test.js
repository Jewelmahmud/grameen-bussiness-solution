/**
 * Phase 5 S4: expenses and supplier payments of staff can wait for approval. A waiting item is not recorded
 * anywhere (no cash book, books or balance change); approving records it then, re-checking that it is still
 * possible; a re-check that fails leaves the request waiting.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const rules = require('../src/approvals/queueRules');
const Bookkeeper = require('../src/finance/bookkeeper');
const AccountingModel = require('../src/models/AccountingModel');
const PurchasingModel = require('../src/models/PurchasingModel');
const SupplierAdvanceModel = require('../src/models/SupplierAdvanceModel');
const ApprovalModel = require('../src/models/ApprovalModel');
const { fakeClient } = require('./helpers/fakeClient');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const S = { tenantUuid: T, businessUuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };
const STAFF = '11111111-1111-4111-8111-111111111111';
const BOSS = '22222222-2222-4222-8222-222222222222';
const ACTOR = { userId: STAFF, role: 'manager', businessUuid: null };
const PO = '61111111-1111-4111-8111-111111111111';
const SUP = '51111111-1111-4111-8111-111111111111';
const EXP = '71111111-1111-4111-8111-111111111111';
const APPROVAL = '81111111-1111-4111-8111-111111111111';
const TODAY = require('../src/warranty/warrantyRules').todayInDhaka();

const rule = [/FROM core\.approval_rules/, [{ enabled: true, threshold: '500', manager_can_approve: true }]];
const filed = [/INSERT INTO core\.approval_requests/, [{ approval_uuid: APPROVAL, status: 'pending' }]];
const verbs = (client) => client.sqls().filter((s) => /^(BEGIN|COMMIT|ROLLBACK)$/.test(s));
/** Statements that record something, other than the request itself. */
const writes = (client) => client.sqls().filter((s) => /^(INSERT|UPDATE|DELETE)/.test(s) && !/core\.approval_requests/.test(s));
const use = (client) => { pool.connect.mockResolvedValue(client); return client; };
const payloadOf = (client) => JSON.parse(client.find(/INSERT INTO core\.approval_requests/)[0].params.find((p) => typeof p === 'string' && p.startsWith('{')));

beforeEach(() => {
  jest.spyOn(Bookkeeper, 'recordExpense').mockResolvedValue(null);
  jest.spyOn(Bookkeeper, 'recordSupplierPayment').mockResolvedValue(null);
  jest.spyOn(Bookkeeper, 'recordSupplierAdvance').mockResolvedValue(null);
});
afterEach(() => jest.restoreAllMocks());

it('knows the two new kinds', () => {
  expect(rules.KINDS).toEqual(['purchase_order', 'stock_adjustment', 'expense', 'supplier_payment']);
});

const expenseRows = [
  [/SELECT 1 FROM finance\.expense_categories/, [{ ok: 1 }]],
  [/FROM finance\.payment_methods/, [{ payment_method_uuid: 'pm' }]],
  [/COUNT\(\*\)/, [{ cnt: '0' }]],
  [/INSERT INTO finance\.expenses/, [{ expense_uuid: EXP, expense_number: 'EXP-1', amount: '900' }]],
];
const expense = { amount: 900, method: 'cash', description: 'ভাড়া', category_uuid: BOSS };

describe('expenses', () => {
  it('of staff at the limit are only asked for', async () => {
    const client = use(fakeClient([rule, filed, ...expenseRows]));
    const out = await AccountingModel.createExpense(S, expense, STAFF, { actor: ACTOR });
    expect(out).toEqual({ queued: true, approval: { approval_uuid: APPROVAL, status: 'pending' } });
    expect(writes(client)).toEqual([]);
    expect(payloadOf(client)).toMatchObject({ amount: 900, method: 'cash', expense_date: TODAY, description: 'ভাড়া', category_uuid: BOSS });
    expect(Bookkeeper.recordExpense).not.toHaveBeenCalled();
    expect(verbs(client)).toEqual(['BEGIN', 'COMMIT']);
  });

  it('are checked before they are queued', async () => {
    const client = use(fakeClient([rule, filed]));
    await expect(AccountingModel.createExpense(S, expense, STAFF, { actor: ACTOR })).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/INSERT/)).toHaveLength(0);
  });

  it.each([['the owner', {}], ['staff below the limit', { actor: ACTOR, amount: 100 }]])('of %s are recorded at once', async (_, { actor, amount }) => {
    const client = use(fakeClient([rule, filed, ...expenseRows]));
    await AccountingModel.createExpense(S, { ...expense, ...(amount ? { amount } : {}) }, STAFF, actor ? { actor } : undefined);
    expect(client.find(/INSERT INTO finance\.expenses/)).toHaveLength(1);
    expect(client.find(/INSERT INTO core\.approval_requests/)).toHaveLength(0);
  });

  it('cannot be raised to the limit by editing', async () => {
    const found = [/SELECT amount FROM finance\.expenses .* FOR UPDATE/, [{ amount: '100' }]];
    const client = use(fakeClient([rule, found]));
    await expect(AccountingModel.updateExpense(S, EXP, { amount: 900 }, { actor: ACTOR })).rejects.toMatchObject({ statusCode: 409 });
    expect(writes(client)).toEqual([]);
    const same = use(fakeClient([rule, found, [/^UPDATE finance\.expenses/, [{ expense_uuid: EXP }]]]));
    await AccountingModel.updateExpense(S, EXP, { amount: 100, description: 'নতুন' }, { actor: ACTOR });
    expect(same.find(/^UPDATE finance\.expenses/)).toHaveLength(1);
  });
});

const order = { po_uuid: PO, po_number: 'PO-1', supplier_uuid: SUP, status: 'received', total_amount: '1000', paid_amount: '0' };
const paymentRows = (po = order) => [
  [/FROM purchasing\.purchase_orders WHERE .* FOR UPDATE/, [po]],
  [/AS returned/, [{ returned: '0', debited: '0' }]],
  [/FROM finance\.payment_methods/, [{ payment_method_uuid: 'pm' }]],
  [/COUNT\(\*\)/, [{ cnt: '0' }]],
  [/INSERT INTO finance\.payments/, [{ payment_uuid: 'pay-1', amount: '600' }]],
  [/^UPDATE purchasing\.purchase_orders/, [po]],
  [/FROM purchasing\.suppliers/, [{ supplier_uuid: SUP, name: 'করিম' }]],
];
const payment = { amount: 600, method: 'bank_transfer', transaction_id: 'TX-1' };

describe('supplier payments', () => {
  it('of staff at the limit are only asked for: the order is untouched', async () => {
    const client = use(fakeClient([rule, filed, ...paymentRows()]));
    const out = await PurchasingModel.payPurchaseOrder(S, PO, payment, STAFF, { actor: ACTOR });
    expect(out.queued).toBe(true);
    expect(writes(client)).toEqual([]);
    expect(payloadOf(client)).toMatchObject({ type: 'order_payment', po_uuid: PO, amount: 600, method: 'bank_transfer', transaction_id: 'TX-1' });
    expect(Bookkeeper.recordSupplierPayment).not.toHaveBeenCalled();
  });

  it('more than owed are refused rather than queued', async () => {
    const client = use(fakeClient([rule, filed, ...paymentRows()]));
    await expect(PurchasingModel.payPurchaseOrder(S, PO, { ...payment, amount: 5000 }, STAFF, { actor: ACTOR }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/INSERT/)).toHaveLength(0);
  });

  it('advances wait too', async () => {
    const client = use(fakeClient([rule, filed, ...paymentRows()]));
    const out = await SupplierAdvanceModel.create(S, SUP, { amount: 700, method: 'cash' }, STAFF, { actor: ACTOR });
    expect(out.queued).toBe(true);
    expect(writes(client)).toEqual([]);
    expect(payloadOf(client)).toMatchObject({ type: 'advance', supplier_uuid: SUP, amount: 700 });
  });
});

describe('deciding', () => {
  const request = (kind, payload) => [/requested_by_uuid, payload FROM core\.approval_requests .* FOR UPDATE/, [{
    approval_uuid: APPROVAL, business_uuid: S.businessUuid, kind, subject_uuid: EXP, status: 'pending',
    requested_by_uuid: STAFF, payload,
  }]];
  const decide = (decision) => ApprovalModel.decide(S, APPROVAL, decision, {}, { userId: BOSS });

  it('approving records the expense as asked, by the requester, approved by the decider, in one transaction', async () => {
    const client = use(fakeClient([request('expense', { ...expense, expense_date: '2026-11-01' }), ...expenseRows]));
    await expect(decide('approved')).resolves.toMatchObject({ status: 'approved' });
    const [insert] = client.find(/INSERT INTO finance\.expenses/);
    expect(insert.sql).toContain('approved_by_uuid');
    expect(insert.params).toEqual(expect.arrayContaining(['2026-11-01', 900, STAFF, BOSS]));
    expect(Bookkeeper.recordExpense).toHaveBeenCalled();
    expect(verbs(client)).toEqual(['BEGIN', 'COMMIT']);
    expect(pool.connect).toHaveBeenCalledTimes(1);
  });

  it('approving pays the order then, with a fresh check', async () => {
    const client = use(fakeClient([request('supplier_payment', { type: 'order_payment', po_uuid: PO, ...payment }), ...paymentRows()]));
    await decide('approved');
    expect(client.find(/INSERT INTO finance\.payments/)).toHaveLength(1);
    expect(client.find(/^UPDATE purchasing\.purchase_orders/)).toHaveLength(1);
  });

  it('a payment no longer possible records nothing and stays waiting', async () => {
    const client = use(fakeClient([request('supplier_payment', { type: 'order_payment', po_uuid: PO, ...payment }),
      ...paymentRows({ ...order, paid_amount: '900' })]));
    await expect(decide('approved')).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/INSERT INTO finance\.payments/)).toHaveLength(0);
    expect(client.find(/^UPDATE core\.approval_requests/)).toHaveLength(0);
    expect(verbs(client)).toEqual(['BEGIN', 'ROLLBACK']);
  });

  it('approving an advance records it', async () => {
    const client = use(fakeClient([request('supplier_payment', { type: 'advance', supplier_uuid: SUP, amount: 700, method: 'cash' }),
      [/FROM purchasing\.suppliers .* FOR UPDATE/, [{ supplier_uuid: SUP }]], ...paymentRows()]));
    await decide('approved');
    expect(client.find(/INSERT INTO finance\.payments/)[0].sql).toContain("'supplier_advance'");
  });

  it('rejecting records nothing', async () => {
    const client = use(fakeClient([request('expense', expense), ...expenseRows]));
    await expect(decide('rejected')).resolves.toMatchObject({ status: 'rejected' });
    expect(writes(client)).toEqual([]);
  });
});

describe('the general payments endpoint', () => {
  it('does not let staff pay a supplier around the approval rule', async () => {
    jest.spyOn(require('../src/utils/safeQuery'), 'execute').mockResolvedValue({ rows: [{ enabled: true, threshold: '500' }] });
    await expect(AccountingModel.createPayment(S, {
      amount: 900, payment_type: 'paid', payment_method_uuid: SUP, supplier_uuid: SUP,
    }, STAFF, { actor: ACTOR })).rejects.toMatchObject({ statusCode: 403 });
  });
});

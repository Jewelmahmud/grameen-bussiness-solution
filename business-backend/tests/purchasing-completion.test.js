/**
 * Phase 5 S3: editing a purchase order, debit notes that change what is owed (defect 4), landed cost that
 * changes cost price and the books (defect 5), and supplier bills as a checking record.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const pool = require('../src/config/database');
const SafeQuery = require('../src/utils/safeQuery');
const Bookkeeper = require('../src/finance/bookkeeper');
const postingRules = require('../src/finance/postingRules');
const PurchasingModel = require('../src/models/PurchasingModel');
const PurchaseExtraModel = require('../src/models/PurchaseExtraModel');
const SupplierBillModel = require('../src/models/SupplierBillModel');
const ApprovalModel = require('../src/models/ApprovalModel');
const { checkOrderEdit, checkStatusChange, payableOf, planPayment } = require('../src/purchasing/purchaseRules');
const { planCostRaise } = require('../src/purchasing/purchaseExtraRules');
const { receivedValue, billCheck, planBill } = require('../src/purchasing/billRules');
const { buildSupplierStatement } = require('../src/finance/ageingRules');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ = 'b1111111-1111-4111-8111-111111111111';
const S = { tenantUuid: TENANT_A, businessUuid: BIZ };
const SUP = '51111111-1111-4111-8111-111111111111';
const SUP2 = '52222222-2222-4222-8222-222222222222';
const PO = '61111111-1111-4111-8111-111111111111';
const P1 = '71111111-1111-4111-8111-111111111111';
const P2 = '72222222-2222-4222-8222-222222222222';
const WH = '81111111-1111-4111-8111-111111111111';
const DN = '91111111-1111-4111-8111-111111111111';

const order = (over = {}) => ({
  po_uuid: PO, po_number: 'PO-202611-0001', supplier_uuid: SUP, warehouse_uuid: WH, status: 'pending',
  total_amount: '1000', paid_amount: '0', purchase_date: '2026-11-01', due_date: null, ...over,
});
const verbs = (client) => client.sqls().filter((s) => /^(BEGIN|COMMIT|ROLLBACK)$/.test(s));
const use = (client) => { pool.connect.mockResolvedValue(client); return client; };

afterEach(() => jest.restoreAllMocks());

describe('editing a purchase order', () => {
  it.each([
    ['approved', { status: 'approved' }],
    ['received', { receivedAny: true }],
    ['paid', { paidAny: true }],
    ['paid from an advance', { advanceApplied: true }],
    ['with a debit note', { debitNoted: true }],
  ])('is refused once the order is %s', (_, over) => {
    expect(checkOrderEdit({ status: 'pending', ...over }).ok).toBe(false);
    expect(checkOrderEdit({ status: 'pending' }).ok).toBe(true);
  });

  const db = (over = {}) => fakeClient([
    [/FROM purchasing\.purchase_orders WHERE .* FOR UPDATE/, [order(over.order)]],
    [/SUM\(received_quantity\)/, [{ received: over.received || '0' }]],
    [/FROM purchasing\.advance_applications/, over.advance || [{ cnt: '0' }]],
    [/FROM purchasing\.debit_notes/, [{ cnt: '0' }]],
    [/FROM purchasing\.suppliers/, [{ payment_terms_days: null, name: 'করিম' }]],
    [/FROM inventory\.warehouses/, [{ business_uuid: BIZ }]],
    [/FROM catalog\.products/, [{ product_uuid: P1 }]],
    [/FROM core\.approval_requests/, over.open || []],
    [/FROM core\.approval_rules/, over.rule || []],
    [/INSERT INTO core\.approval_requests/, [{ approval_uuid: 'new', status: 'pending' }]],
    [/^UPDATE purchasing\.purchase_orders/, (p) => [order({ total_amount: String(p[5]) })]],
  ]);
  const data = { supplier_uuid: SUP, warehouse_uuid: WH, items: [{ product_uuid: P1, quantity: 3, unit_cost: 200 }], total_amount: 1 };

  it('replaces the lines and works out the totals itself', async () => {
    const client = use(db());
    const out = await PurchasingModel.updatePurchaseOrder(S, PO, data, USER_A);
    expect(out.total_amount).toBe('600');
    expect(client.find(/^DELETE FROM purchasing\.purchase_order_items/)).toHaveLength(1);
    expect(client.find(/^INSERT INTO purchasing\.purchase_order_items/)).toHaveLength(1);
    expect(client.find(/inventory\.stock|finance\./)).toHaveLength(0);
    expect(verbs(client)).toEqual(['BEGIN', 'COMMIT']);
  });

  it('is refused with goods received, writing nothing', async () => {
    const client = use(db({ received: '2' }));
    await expect(PurchasingModel.updatePurchaseOrder(S, PO, data, USER_A)).rejects.toMatchObject({ statusCode: 409 });
    expect(client.find(/^(UPDATE|DELETE|INSERT)/)).toHaveLength(0);
  });

  it('asks for approval again: the open request is closed and a new one filed for the new amount', async () => {
    const client = use(db({
      open: [{ approval_uuid: 'old', status: 'pending' }],
      rule: [{ enabled: true, threshold: '500', manager_can_approve: false }],
    }));
    const close = jest.spyOn(ApprovalModel, 'closeIn').mockResolvedValue();
    const out = await PurchasingModel.updatePurchaseOrder(S, PO, data, USER_A, { actor: { userId: USER_A, role: 'manager' } });
    expect(close).toHaveBeenCalledWith(client, S, 'old', 'cancelled', expect.anything());
    expect(out.approval).toEqual({ approval_uuid: 'new', status: 'pending' });
    expect(client.find(/INSERT INTO core\.approval_requests/)[0].params).toEqual(expect.arrayContaining(['purchase_order', PO, 600]));
  });
});

describe('debit notes change what is owed (defect 4)', () => {
  it('count against an order like goods sent back', () => {
    expect(payableOf({ total_amount: 1000, paid_amount: 100 }, 200, 300)).toBe(400);
    expect(() => planPayment({ po: order(), returnedAmount: 0, debitedAmount: 900, amount: 200, method: 'cash' })).toThrow(/বাকি 100/);
    expect(planPayment({ po: order(), debitedAmount: 900, amount: 100, method: 'cash' }).paymentStatus).toBe('paid');
  });

  it('stop an order from being cancelled', () => {
    expect(checkStatusChange('pending', 'cancelled', { debitNoted: true }).ok).toBe(false);
  });

  it('are booked Dr Payable 2000 / Cr Inventory 1200, and the mirror when cancelled', () => {
    const made = postingRules.debitNoteEntry({ number: 'DN-1', date: '2026-11-28', value: 300 });
    expect(made.lines).toEqual([{ code: '2000', debit: 300, credit: 0 }, { code: '1200', debit: 0, credit: 300 }]);
    const undone = postingRules.debitNoteCancelEntry({ number: 'DN-1', date: '2026-11-28', value: 300 });
    expect(undone.lines).toEqual([{ code: '1200', debit: 300, credit: 0 }, { code: '2000', debit: 0, credit: 300 }]);
  });

  const db = ({ owed = '800', po = order(), returned = '0', debited = '0' } = {}) => fakeClient([
    [/FROM purchasing\.purchase_orders WHERE .* FOR UPDATE/, po ? [po] : []],
    [/FROM purchasing\.suppliers .* FOR UPDATE/, [{ supplier_uuid: SUP }]],
    [/AS owed/, [{ owed }]],
    [/AS returned/, [{ returned, debited }]],
    [/COUNT\(\*\)/, [{ cnt: '0' }]],
    [/INSERT INTO purchasing\.debit_notes/, (p) => [{ debit_note_uuid: DN, debit_note_number: p[2], amount: String(p[6]) }]],
  ]);
  const note = (over = {}) => ({ supplier_uuid: SUP, po_uuid: PO, amount: 300, reason: 'ভাঙা', ...over });

  it('are saved and booked in one transaction', async () => {
    const client = use(db());
    const book = jest.spyOn(Bookkeeper, 'recordDebitNote').mockResolvedValue();
    const out = await PurchaseExtraModel.createDebitNote(S, note(), USER_A);
    expect(out.debit_note_number).toMatch(/^DN-\d{6}-0001$/);
    expect(book).toHaveBeenCalledWith(client, S, expect.objectContaining({ note: expect.objectContaining({ debit_note_uuid: DN }) }));
    expect(verbs(client)).toEqual(['BEGIN', 'COMMIT']);
  });

  it.each([
    ['more than the supplier is owed', { owed: '200' }, {}],
    ['more than is owed on the order', { po: order({ paid_amount: '900' }) }, {}],
    ['more than is left after returns and earlier notes', { returned: '500', debited: '300' }, {}],
    ['more than owed without an order', { owed: '100', po: null }, { po_uuid: null }],
  ])('are never %s', async (_, state, over) => {
    const client = use(db(state));
    await expect(PurchaseExtraModel.createDebitNote(S, note(over), USER_A)).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT/)).toHaveLength(0);
  });

  it('refuse an order of another supplier or a cancelled one', async () => {
    use(db({ po: order({ supplier_uuid: SUP2 }) }));
    await expect(PurchaseExtraModel.createDebitNote(S, note())).rejects.toMatchObject({ statusCode: 400 });
    use(db({ po: order({ status: 'cancelled' }) }));
    await expect(PurchaseExtraModel.createDebitNote(S, note())).rejects.toMatchObject({ statusCode: 400 });
  });

  it('can be cancelled once, which reverses the books', async () => {
    const found = (status) => fakeClient([[/FROM purchasing\.debit_notes .* FOR UPDATE/, [{ debit_note_uuid: DN, debit_note_number: 'DN-1', amount: '300', status }]]]);
    const client = use(found('issued'));
    const undo = jest.spyOn(Bookkeeper, 'reverseDebitNote').mockResolvedValue();
    await expect(PurchaseExtraModel.cancelDebitNote(S, DN, USER_A)).resolves.toMatchObject({ status: 'cancelled' });
    expect(undo).toHaveBeenCalled();
    expect(client.find(/^UPDATE purchasing\.debit_notes SET status = 'cancelled'/)).toHaveLength(1);
    use(found('cancelled'));
    await expect(PurchaseExtraModel.cancelDebitNote(S, DN, USER_A)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('lower the supplier statement, balances and order payables; cancelled ones do not', async () => {
    const st = buildSupplierStatement({
      start: '2026-11-01', end: '2026-11-28',
      events: [
        { date: '2026-11-02', kind: 'purchase_order', amount: 1000, ref: 'PO-1' },
        { date: '2026-11-03', kind: 'debit_note', amount: 300, ref: 'DN-1' },
      ],
    });
    expect(st.closing).toBe(700);

    const spy = jest.spyOn(SafeQuery, 'execute').mockImplementation(async (sql) => {
      const q = sql.replace(/\s+/g, ' ');
      if (/FROM purchasing\.suppliers s/.test(q)) return { rows: [{ supplier_uuid: SUP, name: 'করিম', opening_balance: '0', created_at: '2026-01-01' }] };
      if (/FROM purchasing\.debit_notes dn/.test(q)) return { rows: [{ supplier_uuid: SUP, po_uuid: PO, debit_amount: '300' }] };
      if (/FROM purchasing\.purchase_orders po WHERE/.test(q)) return { rows: [{ supplier_uuid: SUP, po_uuid: PO, date: '2026-11-01', due_date: null, amount: '1000' }] };
      return { rows: [] };
    });
    const report = await PurchasingModel.listSupplierBalances(S, { asOfDate: '2026-11-28' });
    expect(report.items[0].total).toBe(700);
    const queries = () => spy.mock.calls.map(([q]) => q.replace(/\s+/g, ' '));
    expect(queries().find((q) => /FROM purchasing\.debit_notes dn/.test(q))).toContain("dn.status <> 'cancelled'");

    spy.mockClear();
    await PurchasingModel.listPurchaseOrders(S, {});
    expect(queries()[0]).toMatch(/purchasing\.debit_notes dn WHERE dn\.po_uuid = po\.po_uuid AND dn\.status <> 'cancelled'/);
    spy.mockClear();
    spy.mockResolvedValue({ rows: [{ supplier_uuid: SUP, name: 'করিম', opening_balance: '0' }] });
    await PurchasingModel.getSupplierStatement(S, SUP, { start: '2026-11-01', end: '2026-11-28' });
    expect(queries()[1]).toContain("'debit_note' AS kind");
  });
});

describe('landed cost raises cost price and is money paid (defect 5)', () => {
  const line = (over) => ({ product_uuid: P1, quantity: 10, unit_cost: 100, on_hand: 20, cost_price: 100, ...over });

  it('spreads each product share over the stock now on hand', () => {
    const plan = planCostRaise([line(), line({ product_uuid: P2, quantity: 5, unit_cost: 200, on_hand: 5, cost_price: 200 })], 200, 'by_value');
    expect(plan).toEqual([
      expect.objectContaining({ product_uuid: P1, allocated: 100, new_cost: 105 }),
      expect.objectContaining({ product_uuid: P2, allocated: 100, new_cost: 220 }),
    ]);
  });

  it('gives nothing to a product with no stock left, and refuses when none has any', () => {
    const plan = planCostRaise([line({ on_hand: 0 }), line({ product_uuid: P2, on_hand: 4 })], 100, 'equal');
    expect(plan).toEqual([expect.objectContaining({ product_uuid: P2, allocated: 100, new_cost: 125 })]);
    expect(() => planCostRaise([line({ on_hand: 0 })], 100, 'equal')).toThrow(/স্টকে/);
    expect(() => planCostRaise([line({ quantity: 0 })], 100, 'equal')).toThrow();
  });

  const db = ({ po = order({ status: 'received' }), received = '10' } = {}) => fakeClient([
    [/FROM purchasing\.purchase_orders WHERE .* FOR UPDATE/, [po]],
    [/FROM purchasing\.purchase_order_items/, [{ product_uuid: P1, product_name: 'রড', quantity: received, unit_cost: '100' }]],
    [/FROM catalog\.products .* FOR UPDATE/, [{ product_uuid: P1, cost_price: '100' }]],
    [/FROM inventory\.stock/, [{ product_uuid: P1, on_hand: '20' }]],
    [/COUNT\(\*\)/, [{ cnt: '0' }]],
    [/INSERT INTO finance\.payment_methods/, []],
    [/FROM finance\.payment_methods/, [{ payment_method_uuid: 'pm' }]],
    [/INSERT INTO purchasing\.landed_costs/, [{ landed_cost_uuid: 'lc', amount: '200' }]],
    [/INSERT INTO finance\.payments/, [{ payment_uuid: 'pay' }]],
  ]);
  const body = { cost_type: 'freight', amount: 200, method: 'cash' };

  it('pays, records, raises cost price and books it in one transaction', async () => {
    const client = use(db());
    const book = jest.spyOn(Bookkeeper, 'recordLandedCost').mockResolvedValue();
    const out = await PurchaseExtraModel.addLandedCost(S, PO, body, USER_A);
    const [pay] = client.find(/INSERT INTO finance\.payments/);
    expect(pay.sql).toContain("'paid', 'landed_cost'");
    expect(pay.params).toContain(200);
    const [raise] = client.find(/^UPDATE catalog\.products SET cost_price/);
    expect(raise.params).toEqual(expect.arrayContaining([110, P1]));
    expect(out.allocation).toEqual([expect.objectContaining({ product_uuid: P1, allocated: 200, new_cost: 110 })]);
    expect(book).toHaveBeenCalledWith(client, S, expect.objectContaining({ amount: 200, method: 'cash', paymentUuid: 'pay' }));
    expect(verbs(client)).toEqual(['BEGIN', 'COMMIT']);
  });

  it('books Dr Inventory / Cr the money account', () => {
    expect(postingRules.landedCostEntry({ number: 'PAY-1', date: '2026-11-28', amount: 200, methodType: 'mobile_banking' }).lines)
      .toEqual([{ code: '1200', debit: 200, credit: 0 }, { code: '1020', debit: 0, credit: 200 }]);
  });

  it.each([
    ['without a payment method', {}, { method: undefined }, 400],
    ['before goods are received', { po: order(), received: '0' }, {}, 400],
    ['on a cancelled order', { po: order({ status: 'cancelled' }) }, {}, 400],
  ])('is refused %s', async (_, state, over, status) => {
    const client = use(db(state));
    await expect(PurchaseExtraModel.addLandedCost(S, PO, { ...body, ...over }, USER_A)).rejects.toMatchObject({ statusCode: status });
    expect(client.find(/^(INSERT|UPDATE)/)).toHaveLength(0);
  });
});

describe('supplier bills are a checking record', () => {
  const items = [{ quantity: '10', received_quantity: '4', total: '1000' }, { quantity: '2', received_quantity: '2', total: '500' }];

  it('compare with the value received (the order total when everything arrived)', () => {
    expect(receivedValue({ status: 'partial', total_amount: '1550' }, items)).toBe(900);
    expect(receivedValue({ status: 'received', total_amount: '1550' }, items)).toBe(1550);
    expect(billCheck(900, 900)).toEqual({ received_value: 900, billed_total: 900, difference: 0, matches: true });
    expect(billCheck(900, 1000)).toMatchObject({ difference: 100, matches: false });
  });

  it('need a number, a positive amount and sane dates', () => {
    const ok = { po_uuid: PO, bill_number: ' INV-9 ', amount: '100', bill_date: '2026-11-01', due_date: '2026-11-15' };
    expect(planBill(ok, { today: '2026-11-28' })).toMatchObject({ billNumber: 'INV-9', amount: 100, dueDate: '2026-11-15' });
    expect(() => planBill({ ...ok, bill_number: ' ' }, { today: '2026-11-28' })).toThrow();
    expect(() => planBill({ ...ok, amount: 0 }, { today: '2026-11-28' })).toThrow();
    expect(() => planBill({ ...ok, due_date: '2026-10-01' }, { today: '2026-11-28' })).toThrow();
  });

  const db = (insert = [{ bill_uuid: 'bill', amount: '1000' }]) => fakeClient([
    [/FROM purchasing\.purchase_orders WHERE .* FOR UPDATE/, [order({ status: 'partial', total_amount: '1550' })]],
    [/FROM purchasing\.purchase_order_items/, items],
    [/INSERT INTO purchasing\.supplier_bills/, insert],
    [/SUM\(amount\)/, [{ billed: '1000' }]],
  ]);
  const body = { po_uuid: PO, bill_number: 'INV-9', amount: 1000 };

  it('are saved with a warning figure and change no money, stock or balance', async () => {
    const client = use(db());
    const out = await SupplierBillModel.create(S, body, USER_A);
    expect(out.check).toMatchObject({ received_value: 900, billed_total: 1000, difference: 100, matches: false });
    expect(client.find(/finance\.|inventory\.|UPDATE purchasing/)).toHaveLength(0);
  });

  it('refuse the same bill number of a supplier twice with a Bangla 409', async () => {
    use(db(Object.assign(new Error('duplicate'), { code: '23505' })));
    await expect(SupplierBillModel.create(S, body, USER_A)).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('routes', () => {
  const app = createApp();
  const token = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(S);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'byabshayi', features: ['purchasing'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  });

  it.each([
    ['put', `/api/v1/purchasing/purchase-orders/${PO}`, () => PurchasingModel, 'updatePurchaseOrder', 200],
    ['post', `/api/v1/purchasing/debit-notes/${DN}/cancel`, () => PurchaseExtraModel, 'cancelDebitNote', 200],
    ['get', '/api/v1/purchasing/bills', () => SupplierBillModel, 'list', 200],
    ['post', '/api/v1/purchasing/bills', () => SupplierBillModel, 'create', 201],
    ['post', `/api/v1/purchasing/bills/${DN}/cancel`, () => SupplierBillModel, 'cancel', 200],
  ])('%s %s', async (method, url, model, fn, status) => {
    const spy = jest.spyOn(model(), fn).mockResolvedValue({});
    const res = await request(app)[method](url).set(token).send({ supplier_uuid: SUP, warehouse_uuid: WH, items: [] });
    expect(res.status).toBe(status);
    expect(spy).toHaveBeenCalled();
  });
});

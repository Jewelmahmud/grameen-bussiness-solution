/**
 * Phase 5 item 8 slice 2: the approval queue for purchase orders and stock adjustments
 * (design 2026-11-28 §5). The owner never needs approval; staff at or above the threshold are
 * queued; nobody approves their own request.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const SafeQuery = require('../src/utils/safeQuery');
const ApprovalModel = require('../src/models/ApprovalModel');
const PurchasingModel = require('../src/models/PurchasingModel');
const PurchaseRequisitionModel = require('../src/models/PurchaseRequisitionModel');
const SupplierAdvanceModel = require('../src/models/SupplierAdvanceModel');
const InventoryModel = require('../src/models/InventoryModel');
const MemberModel = require('../src/models/MemberModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const StockLedger = require('../src/inventory/stockLedger');
const Bookkeeper = require('../src/finance/bookkeeper');
const rules = require('../src/approvals/queueRules');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A, USER_B } = require('./helpers/auth');

const T = TENANT_A;
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S = { tenantUuid: T, businessUuid: B };
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SUP = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const PO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const ADJ = 'eeeeeeee-1111-4111-8111-111111111111';
const APR = 'aaaaaaaa-2222-4222-8222-222222222222';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const STAFF = { userId: USER_B, role: 'staff', businessUuid: B };
const MANAGER = { userId: USER_B, role: 'manager', businessUuid: null };
const status = (statusCode) => expect.objectContaining({ statusCode });

const useClient = (client) => { pool.connect.mockResolvedValue(client); return client; };
beforeEach(() => pool.connect.mockReset());
afterEach(() => jest.restoreAllMocks());

const RULE = /FROM core\.approval_rules/;
const PENDING = /FROM core\.approval_requests .*status = 'pending'/;
const FILE = /^INSERT INTO core\.approval_requests/;
const CLOSE = /^UPDATE core\.approval_requests/;
const ruleRow = (over = {}) => ({ enabled: true, threshold: '500.00', manager_can_approve: false, ...over });
const pendingRow = (over = {}) => ({
  approval_uuid: APR, kind: 'purchase_order', subject_uuid: PO, subject_number: 'PO-1', amount: '1000',
  status: 'pending', requested_by_uuid: USER_B, business_uuid: B, ...over,
});

// ── Rules ───────────────────────────────────────────────────────────────────
describe('queueRules.planRule', () => {
  it('knows only the two kinds', () => {
    expect(() => rules.planRule('payment', {})).toThrow(status(400));
  });
  it('cleans the settings and refuses a negative or nonsense threshold', () => {
    expect(rules.planRule('purchase_order', { enabled: true, threshold: '1000.456', manager_can_approve: 'true' }))
      .toEqual({ kind: 'purchase_order', enabled: true, threshold: 1000.46, managerCanApprove: true });
    expect(rules.planRule('stock_adjustment', {})).toEqual({ kind: 'stock_adjustment', enabled: false, threshold: 0, managerCanApprove: false });
    expect(() => rules.planRule('purchase_order', { threshold: -1 })).toThrow(status(400));
    expect(() => rules.planRule('purchase_order', { threshold: 'abc' })).toThrow(status(400));
  });
});

describe('queueRules.needsApproval', () => {
  it('queues staff at or above the threshold when the rule is on', () => {
    expect(rules.needsApproval(ruleRow(), STAFF, 500)).toBe(true);
    expect(rules.needsApproval(ruleRow(), MANAGER, 900)).toBe(true);
  });
  it('lets the owner, small amounts, and switched-off rules through', () => {
    expect(rules.needsApproval(ruleRow(), null, 100000)).toBe(false);
    expect(rules.needsApproval(ruleRow(), STAFF, 499.99)).toBe(false);
    expect(rules.needsApproval(ruleRow({ enabled: false }), STAFF, 900)).toBe(false);
    expect(rules.needsApproval(null, STAFF, 900)).toBe(false);
  });
});

describe('queueRules.assertMayDecide', () => {
  const asked = { requested_by_uuid: USER_B };
  it('lets the owner decide', () => {
    expect(() => rules.assertMayDecide(ruleRow(), null, asked, USER_A)).not.toThrow();
  });
  it('lets a manager decide only when the rule says so', () => {
    expect(() => rules.assertMayDecide(ruleRow(), { ...MANAGER, userId: USER_A }, asked, USER_A)).toThrow(status(403));
    expect(() => rules.assertMayDecide(ruleRow({ manager_can_approve: true }), { ...MANAGER, userId: USER_A }, asked, USER_A)).not.toThrow();
  });
  it('never lets other staff decide, or anyone decide their own request', () => {
    expect(() => rules.assertMayDecide(ruleRow({ manager_can_approve: true }), { ...STAFF, userId: USER_A }, asked, USER_A)).toThrow(status(403));
    expect(() => rules.assertMayDecide(ruleRow({ manager_can_approve: true }), MANAGER, asked, USER_B)).toThrow(status(403));
  });
  it('keeps a manager tied to one business out of another', () => {
    const manager = { userId: USER_A, role: 'manager', businessUuid: 'other' };
    expect(() => rules.assertMayDecide(ruleRow({ manager_can_approve: true }), manager, { ...asked, business_uuid: B }, USER_A)).toThrow(status(403));
  });
});

// ── Purchase orders ─────────────────────────────────────────────────────────
describe('PurchasingModel.createPurchaseOrder and approval', () => {
  const data = { supplier_uuid: SUP, warehouse_uuid: W, items: [{ product_uuid: P1, quantity: 10, unit_cost: 100 }] };
  const db = (rule) => useClient(fakeClient([
    [/^SELECT payment_terms_days FROM purchasing\.suppliers/, [{ payment_terms_days: null }]],
    [/^SELECT business_uuid FROM inventory\.warehouses/, [{ business_uuid: B }]],
    [/^SELECT product_uuid FROM catalog\.products/, [{ product_uuid: P1 }]],
    [/^SELECT COUNT\(\*\) AS cnt/, [{ cnt: '0' }]],
    [/^INSERT INTO purchasing\.purchase_orders/, [{ po_uuid: PO, po_number: 'PO-1', total_amount: '1000' }]],
    [/^SELECT name FROM purchasing\.suppliers/, [{ name: 'Karim Traders' }]],
    [RULE, rule ? [rule] : []],
    [FILE, [{ approval_uuid: APR, status: 'pending' }]],
  ]));

  it('files a request, inside the transaction, when staff order at or above the threshold', async () => {
    const client = db(ruleRow());
    const po = await PurchasingModel.createPurchaseOrder(S, data, USER_B, { actor: STAFF });
    expect(po.approval).toEqual({ approval_uuid: APR, status: 'pending' });
    const [filed] = client.find(FILE);
    expect(filed.params).toEqual([T, B, 'purchase_order', PO, 'PO-1', 1000, 'Karim Traders', USER_B]);
    const sqls = client.sqls();
    expect(sqls.findIndex((s) => FILE.test(s))).toBeLessThan(sqls.indexOf('COMMIT'));
  });

  it('does not queue the owner, a small order, or a business without the rule', async () => {
    let client = db(ruleRow());
    expect((await PurchasingModel.createPurchaseOrder(S, data, USER_A)).approval).toBeUndefined();
    expect(client.find(FILE)).toHaveLength(0);
    client = db(ruleRow({ threshold: '5000' }));
    await PurchasingModel.createPurchaseOrder(S, data, USER_B, { actor: STAFF });
    expect(client.find(FILE)).toHaveLength(0);
    client = db(null);
    await PurchasingModel.createPurchaseOrder(S, data, USER_B, { actor: STAFF });
    expect(client.find(FILE)).toHaveLength(0);
  });

  it('refuses money up front on an order that has to be approved, writing nothing', async () => {
    const client = db(ruleRow());
    await expect(PurchasingModel.createPurchaseOrder(S, { ...data, paid_amount: 100 }, USER_B, { actor: STAFF }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^INSERT INTO purchasing\.purchase_orders/)).toHaveLength(0);
    expect(client.find(/^INSERT INTO finance\.payments/)).toHaveLength(0);
    expect(client.sqls()).toContain('ROLLBACK');
  });
});

describe('an order waiting for approval', () => {
  const PO_ROW = { po_uuid: PO, po_number: 'PO-1', status: 'pending', warehouse_uuid: W, supplier_uuid: SUP, total_amount: '1000', paid_amount: '0' };
  const db = (extra = []) => useClient(fakeClient([
    [/^SELECT \* FROM purchasing\.purchase_orders .* FOR UPDATE/, [PO_ROW]],
    [PENDING, [pendingRow()]],
    [/^UPDATE purchasing\.purchase_orders SET status/, [{ ...PO_ROW, status: 'cancelled' }]],
    [/AS received FROM purchasing\.purchase_order_items/, [{ received: '0' }]],
    ...extra,
  ]));
  const writes = (client) => client.sqls().filter((s) => /^(INSERT|UPDATE)/.test(s));

  it('cannot be received', async () => {
    const client = db();
    await expect(PurchasingModel.receiveGoods(S, PO, [{ product_uuid: P1, received_quantity: 1 }], USER_A))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(writes(client)).toHaveLength(0);
  });
  it('cannot be paid', async () => {
    const client = db();
    await expect(PurchasingModel.payPurchaseOrder(S, PO, { amount: 10, method: 'cash' }, USER_A)).rejects.toMatchObject({ statusCode: 409 });
    expect(writes(client)).toHaveLength(0);
  });
  it('cannot take an advance', async () => {
    const client = db();
    await expect(SupplierAdvanceModel.apply(S, PO, { amount: 10 }, USER_A)).rejects.toMatchObject({ statusCode: 409 });
    expect(writes(client)).toHaveLength(0);
  });
  it('cannot be approved by hand', async () => {
    const client = db();
    await expect(PurchasingModel.updatePurchaseOrderStatus(S, PO, 'approved')).rejects.toMatchObject({ statusCode: 409 });
    expect(writes(client)).toHaveLength(0);
  });
  it('may be cancelled, which closes the request', async () => {
    const client = db();
    await PurchasingModel.updatePurchaseOrderStatus(S, PO, 'cancelled');
    const [closed] = client.find(CLOSE);
    expect(closed.params).toEqual(['cancelled', null, null, T, B, APR]);
  });
});

describe('requisition conversion by staff', () => {
  it('passes the actor on to the order, so it is queued like any other', async () => {
    jest.spyOn(PurchaseRequisitionModel, 'get').mockResolvedValue({
      requisition_uuid: 'r', requisition_number: 'REQ-1', status: 'approved', warehouse_uuid: W,
      items: [{ product_uuid: P1, variant_uuid: null, quantity: 1 }],
    });
    const create = jest.spyOn(PurchasingModel, 'createPurchaseOrder').mockResolvedValue({ po_uuid: PO });
    await PurchaseRequisitionModel.convert(S, 'r', { supplier_uuid: SUP, items: [{ product_uuid: P1, unit_cost: 1 }] }, USER_B, { actor: STAFF });
    expect(create.mock.calls[0][3]).toMatchObject({ actor: STAFF });
  });
});

// ── Stock adjustments ───────────────────────────────────────────────────────
describe('InventoryModel.applyAdjustment and approval', () => {
  const ADJ_ROW = { adjustment_uuid: ADJ, warehouse_uuid: W, business_uuid: B, approved_by_uuid: null };
  const db = ({ rule = ruleRow(), pending = null, value = '800' } = {}) => useClient(fakeClient([
    [/^SELECT a\.adjustment_uuid.*FOR UPDATE OF a/, [ADJ_ROW]],
    [PENDING, pending ? [pending] : []],
    [RULE, rule ? [rule] : []],
    [/AS value/, [{ value }]],
    [/AS summary/, [{ summary: 'Main store' }]],
    [FILE, [{ approval_uuid: APR, status: 'pending' }]],
    [/^SELECT product_uuid, variant_uuid, difference/, [{ product_uuid: P1, variant_uuid: null, difference: '-4' }]],
    [/^UPDATE inventory\.stock_adjustments/, [{ adjustment_uuid: ADJ, approved_by_uuid: USER_A }]],
  ]));
  let ledger;
  beforeEach(() => { ledger = jest.spyOn(StockLedger, 'applyDelta').mockResolvedValue({}); });

  it('files a request instead of changing stock for staff at or above the threshold', async () => {
    const client = db();
    const res = await InventoryModel.applyAdjustment(T, ADJ, USER_B, { actor: STAFF });
    expect(res).toMatchObject({ adjustment_uuid: ADJ, queued: true, approval: { approval_uuid: APR } });
    expect(ledger).not.toHaveBeenCalled();
    expect(client.find(FILE)[0].params).toEqual([T, B, 'stock_adjustment', ADJ, null, 800, 'Main store', USER_B]);
  });

  it('returns the open request when staff apply it again', async () => {
    const client = db({ pending: pendingRow({ kind: 'stock_adjustment', subject_uuid: ADJ }) });
    const res = await InventoryModel.applyAdjustment(T, ADJ, USER_B, { actor: STAFF });
    expect(res.queued).toBe(true);
    expect(client.find(FILE)).toHaveLength(0);
    expect(ledger).not.toHaveBeenCalled();
  });

  it('applies a small one straight away', async () => {
    db({ value: '10' });
    await InventoryModel.applyAdjustment(T, ADJ, USER_B, { actor: STAFF });
    expect(ledger).toHaveBeenCalledTimes(1);
  });

  it('the owner applies directly, which approves the open request', async () => {
    const client = db({ pending: pendingRow({ kind: 'stock_adjustment', subject_uuid: ADJ }) });
    await InventoryModel.applyAdjustment(T, ADJ, USER_A);
    expect(ledger).toHaveBeenCalledTimes(1);
    expect(client.find(CLOSE)[0].params).toEqual(['approved', USER_A, null, T, B, APR]);
  });

  it("refuses staff of one business applying another business's adjustment", async () => {
    db();
    await expect(InventoryModel.applyAdjustment(T, ADJ, USER_B, { actor: { ...STAFF, businessUuid: 'other' } }))
      .rejects.toMatchObject({ statusCode: 403 });
    expect(ledger).not.toHaveBeenCalled();
  });
});

// ── Deciding ────────────────────────────────────────────────────────────────
describe('ApprovalModel.decide', () => {
  const db = ({ row = pendingRow(), rule = ruleRow(), poRows = [{ po_uuid: PO }] } = {}) => useClient(fakeClient([
    [/^SELECT .* FROM core\.approval_requests .* FOR UPDATE/, row ? [row] : []],
    [RULE, rule ? [rule] : []],
    [/^UPDATE purchasing\.purchase_orders/, poRows],
  ]));

  it('approving an order marks it approved and closes the request together', async () => {
    const client = db();
    const res = await ApprovalModel.decide(S, APR, 'approved', { note: 'ঠিক আছে' }, { userId: USER_A, actor: null });
    expect(res).toMatchObject({ approval_uuid: APR, status: 'approved' });
    expect(client.find(/^UPDATE purchasing\.purchase_orders/)[0].params).toEqual(['approved', T, B, PO]);
    expect(client.find(CLOSE)[0].params).toEqual(['approved', USER_A, 'ঠিক আছে', T, B, APR]);
    expect(client.sqls().filter((s) => s === 'BEGIN')).toHaveLength(1);
  });

  it('rejecting an order cancels it', async () => {
    const client = db();
    await ApprovalModel.decide(S, APR, 'rejected', {}, { userId: USER_A, actor: null });
    expect(client.find(/^UPDATE purchasing\.purchase_orders/)[0].params).toEqual(['cancelled', T, B, PO]);
  });

  it('refuses when the order is no longer waiting', async () => {
    const client = db({ poRows: [] });
    await expect(ApprovalModel.decide(S, APR, 'approved', {}, { userId: USER_A, actor: null })).rejects.toMatchObject({ statusCode: 409 });
    expect(client.sqls()).toContain('ROLLBACK');
  });

  it('approving an adjustment moves the stock in the same transaction', async () => {
    const client = db({ row: pendingRow({ kind: 'stock_adjustment', subject_uuid: ADJ }) });
    const apply = jest.spyOn(InventoryModel, 'applyAdjustmentIn').mockResolvedValue({});
    await ApprovalModel.decide(S, APR, 'approved', {}, { userId: USER_A, actor: null });
    expect(apply).toHaveBeenCalledWith(client, T, ADJ, USER_A);
  });

  it('rejecting an adjustment moves nothing', async () => {
    db({ row: pendingRow({ kind: 'stock_adjustment', subject_uuid: ADJ }) });
    const apply = jest.spyOn(InventoryModel, 'applyAdjustmentIn').mockResolvedValue({});
    await ApprovalModel.decide(S, APR, 'rejected', {}, { userId: USER_A, actor: null });
    expect(apply).not.toHaveBeenCalled();
  });

  it('refuses a second decision, an unknown request, a nonsense decision and a person without the right', async () => {
    db({ row: pendingRow({ status: 'approved' }) });
    await expect(ApprovalModel.decide(S, APR, 'approved', {}, { userId: USER_A, actor: null })).rejects.toMatchObject({ statusCode: 409 });
    db({ row: null });
    await expect(ApprovalModel.decide(S, APR, 'approved', {}, { userId: USER_A, actor: null })).rejects.toMatchObject({ statusCode: 404 });
    await expect(ApprovalModel.decide(S, APR, 'cancelled', {}, { userId: USER_A, actor: null })).rejects.toMatchObject({ statusCode: 400 });
    await expect(ApprovalModel.decide(S, 'x', 'approved', {}, { userId: USER_A, actor: null })).rejects.toMatchObject({ statusCode: 400 });
    const client = db();
    await expect(ApprovalModel.decide(S, APR, 'approved', {}, { userId: USER_B, actor: MANAGER })).rejects.toMatchObject({ statusCode: 403 });
    expect(client.find(CLOSE)).toHaveLength(0);
  });
});

describe('ApprovalModel rules and list', () => {
  it('shows every kind, switched off until saved', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValue({
      rows: [{ kind: 'purchase_order', enabled: true, threshold: '1000.00', manager_can_approve: true }],
    });
    expect(await ApprovalModel.listRules(S)).toEqual([
      { kind: 'purchase_order', enabled: true, threshold: 1000, manager_can_approve: true },
      { kind: 'stock_adjustment', enabled: false, threshold: 0, manager_can_approve: false },
      { kind: 'expense', enabled: false, threshold: 0, manager_can_approve: false },
      { kind: 'supplier_payment', enabled: false, threshold: 0, manager_can_approve: false },
    ]);
  });
  it('saves one rule per business and kind', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({
      rows: [{ kind: 'purchase_order', enabled: true, threshold: '50', manager_can_approve: false }],
    });
    await ApprovalModel.saveRule(S, 'purchase_order', { enabled: true, threshold: 50 }, USER_A);
    const [sql, params] = spy.mock.calls[0];
    expect(sql).toMatch(/ON CONFLICT \(tenant_uuid, business_uuid, kind\) DO UPDATE/);
    expect(params).toEqual([T, B, 'purchase_order', true, 50, false, USER_A]);
  });
  it('lists requests of the business, only their own for plain staff', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [pendingRow()] });
    const rows = await ApprovalModel.list(S, { status: 'pending' }, { requestedBy: USER_B });
    expect(spy.mock.calls[0][1].slice(0, 4)).toEqual([T, B, 'pending', USER_B]);
    expect(rows[0].amount).toBe(1000);
  });
});

// ── Routes ──────────────────────────────────────────────────────────────────
describe('/api/v1/approvals', () => {
  const owner = () => bearer(USER_A, 'grameen_business_tenant');
  const staff = () => bearer(USER_B, 'saas_user');
  const base = '/api/v1/approvals';
  const member = (role) => ({ tenant_uuid: T, user_uuid: USER_B, role, business_uuid: B, status: 'active' });
  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(T);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(B);
  });

  it('needs a login', async () => {
    expect((await request(createApp()).get(`${base}/requests`)).status).toBe(401);
  });

  it('refuses someone who is neither owner nor staff', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(null);
    expect((await request(createApp()).get(`${base}/requests`).set(staff())).status).toBe(403);
  });

  it('lets the owner read and change rules and decide requests', async () => {
    const list = jest.spyOn(ApprovalModel, 'list').mockResolvedValue([]);
    jest.spyOn(ApprovalModel, 'listRules').mockResolvedValue([]);
    const save = jest.spyOn(ApprovalModel, 'saveRule').mockResolvedValue({});
    const decide = jest.spyOn(ApprovalModel, 'decide').mockResolvedValue({ status: 'approved' });
    const app = createApp();
    expect((await request(app).get(`${base}/requests?status=pending`).set(owner())).status).toBe(200);
    expect(list).toHaveBeenCalledWith(S, expect.objectContaining({ status: 'pending' }), { requestedBy: null });
    expect((await request(app).get(`${base}/rules`).set(owner())).status).toBe(200);
    expect((await request(app).put(`${base}/rules/purchase_order`).set(owner()).send({ enabled: true })).status).toBe(200);
    expect(save).toHaveBeenCalledWith(S, 'purchase_order', expect.objectContaining({ enabled: true }), USER_A);
    for (const [action, decision] of [['approve', 'approved'], ['reject', 'rejected']]) {
      expect((await request(app).post(`${base}/requests/${APR}/${action}`).set(owner()).send({ note: 'n' })).status).toBe(200);
      expect(decide).toHaveBeenLastCalledWith(S, APR, decision, expect.objectContaining({ note: 'n' }), { userId: USER_A, actor: null });
    }
  });

  it('shows staff only their own requests, lets a manager see all, and keeps rules to the owner', async () => {
    const find = jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('staff'));
    const list = jest.spyOn(ApprovalModel, 'list').mockResolvedValue([]);
    const save = jest.spyOn(ApprovalModel, 'saveRule');
    const decide = jest.spyOn(ApprovalModel, 'decide').mockResolvedValue({});
    const app = createApp();
    await request(app).get(`${base}/requests`).set(staff());
    expect(list).toHaveBeenLastCalledWith(S, expect.anything(), { requestedBy: USER_B });
    expect((await request(app).put(`${base}/rules/purchase_order`).set(staff()).send({})).status).toBe(403);
    expect(save).not.toHaveBeenCalled();
    find.mockResolvedValue(member('manager'));
    await request(app).get(`${base}/requests`).set(staff());
    expect(list).toHaveBeenLastCalledWith(S, expect.anything(), { requestedBy: null });
    await request(app).post(`${base}/requests/${APR}/approve`).set(staff()).send({});
    expect(decide).toHaveBeenLastCalledWith(S, APR, 'approved', expect.anything(),
      { userId: USER_B, actor: { userId: USER_B, role: 'manager', businessUuid: B } });
  });

  it('hands the staff actor to the order and the adjustment, and answers 202 when queued', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('manager'));
    const actor = { userId: USER_B, role: 'manager', businessUuid: B };
    const create = jest.spyOn(PurchasingModel, 'createPurchaseOrder').mockResolvedValue({ po_uuid: PO });
    const apply = jest.spyOn(InventoryModel, 'applyAdjustment').mockResolvedValue({ queued: true });
    const app = createApp();
    await request(app).post('/api/v1/purchasing/purchase-orders').set(staff())
      .send({ supplier_uuid: SUP, warehouse_uuid: W });
    expect(create).toHaveBeenCalledWith(S, expect.anything(), USER_B, { actor });
    const res = await request(app).post(`/api/v1/inventory/adjustments/${ADJ}/apply`).set(staff());
    expect(apply).toHaveBeenCalledWith(T, ADJ, USER_B, { actor });
    expect(res.status).toBe(202);
    expect(res.body.message).toMatch(/অনুমোদন/);
  });
});

describe('migration 020', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'migrations', '020_approval_queue.sql'), 'utf8');
  it('adds rules and requests, one open request per document', () => {
    ['approval_rules', 'approval_requests'].forEach((t) => expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS core\\.${t} \\(`)));
    expect(sql).toMatch(/UNIQUE \(tenant_uuid, business_uuid, kind\)/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS \w+\s+ON core\.approval_requests \(tenant_uuid, kind, subject_uuid\)\s+WHERE status = 'pending'/);
  });
  it('is additive and safe to run again', () => {
    expect(sql).not.toMatch(/\bDROP\b|\bDELETE FROM\b|\bTRUNCATE\b/i);
    expect(sql.match(/CREATE TABLE(?! IF NOT EXISTS)/)).toBeNull();
    expect(sql.match(/CREATE (UNIQUE )?INDEX(?! IF NOT EXISTS)/)).toBeNull();
  });
});

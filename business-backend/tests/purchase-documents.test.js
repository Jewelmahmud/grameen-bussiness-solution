/**
 * Phase 5 item 5 slice 2: purchase requisitions (ask, approve, turn into an order) and goods
 * received notes (every receipt writes one; rejected goods never enter stock).
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const SafeQuery = require('../src/utils/safeQuery');
const PurchasingModel = require('../src/models/PurchasingModel');
const PurchaseRequisitionModel = require('../src/models/PurchaseRequisitionModel');
const GoodsReceiptModel = require('../src/models/GoodsReceiptModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const Bookkeeper = require('../src/finance/bookkeeper');
const rules = require('../src/purchasing/documentRules');
const Permissions = require('../src/auth/permissions');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S = { tenantUuid: T, businessUuid: B };
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SUP = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const PO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const REQ = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const P2 = 'cccccccc-cccc-4ccc-8ccc-000000000002';
const V1 = 'cccccccc-cccc-4ccc-8ccc-00000000000a';
const U = USER_A;
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
const bad = { statusCode: 400 };

const useClient = (client) => { pool.connect.mockResolvedValue(client); return client; };
beforeEach(() => pool.connect.mockReset());
afterEach(() => jest.restoreAllMocks());

// ── Rules ───────────────────────────────────────────────────────────────────
describe('documentRules.planRequisition', () => {
  const lines = [{ product_uuid: P1, quantity: '5' }];
  it('needs at least one product with a quantity above zero', () => {
    expect(() => rules.planRequisition({})).toThrow(expect.objectContaining(bad));
    expect(() => rules.planRequisition({ items: [] })).toThrow(expect.objectContaining(bad));
    expect(() => rules.planRequisition({ items: [{ product_uuid: P1, quantity: 0 }] })).toThrow(expect.objectContaining(bad));
    expect(() => rules.planRequisition({ items: [{ product_uuid: 'x', quantity: 1 }] })).toThrow(expect.objectContaining(bad));
  });
  it('refuses the same product twice and a bad date or warehouse', () => {
    expect(() => rules.planRequisition({ items: [...lines, ...lines] })).toThrow(expect.objectContaining(bad));
    expect(() => rules.planRequisition({ items: lines, needed_by: '2026-13-01' })).toThrow(expect.objectContaining(bad));
    expect(() => rules.planRequisition({ items: lines, warehouse_uuid: 'x' })).toThrow(expect.objectContaining(bad));
  });
  it('returns clean lines', () => {
    expect(rules.planRequisition({ items: [{ product_uuid: P1, quantity: '5', note: ' জরুরি ' }], needed_by: '', note: ' ' })).toEqual({
      warehouseUuid: null, neededBy: null, note: null,
      items: [{ productUuid: P1, variantUuid: null, quantity: 5, note: 'জরুরি' }],
    });
  });
});

describe('documentRules.checkDecision', () => {
  it('moves pending to approved, rejected or cancelled, and nothing else', () => {
    ['approved', 'rejected', 'cancelled'].forEach((next) => expect(() => rules.checkDecision('pending', next)).not.toThrow());
    expect(() => rules.checkDecision('pending', 'converted')).toThrow(expect.objectContaining({ statusCode: 400 }));
    ['approved', 'rejected', 'cancelled', 'converted'].forEach((now) => expect(() => rules.checkDecision(now, 'approved'))
      .toThrow(expect.objectContaining({ statusCode: 409 })));
  });
});

describe('documentRules.planReceipt', () => {
  it('keeps only the lines with something that arrived, good or bad', () => {
    const plan = rules.planReceipt([
      { product_uuid: P1, received_quantity: 4, rejected_quantity: '1', reject_reason: ' ভাঙা ' },
      { product_uuid: P2, received_quantity: 0 },
    ], { challan_number: ' CH-9 ', note: '' }, { today: TODAY });
    expect(plan).toEqual({
      receivedDate: TODAY, challanNumber: 'CH-9', note: null,
      lines: [{ productUuid: P1, variantUuid: null, received: 4, rejected: 1, reason: 'ভাঙা' }],
    });
  });
  it('refuses nothing at all, negative numbers, and a future or impossible date', () => {
    const ok = [{ product_uuid: P1, received_quantity: 1 }];
    expect(() => rules.planReceipt([{ product_uuid: P1, received_quantity: 0 }], {}, { today: TODAY })).toThrow(expect.objectContaining(bad));
    expect(() => rules.planReceipt([{ product_uuid: P1, received_quantity: -1 }], {}, { today: TODAY })).toThrow(expect.objectContaining(bad));
    expect(() => rules.planReceipt([{ product_uuid: P1, received_quantity: 1, rejected_quantity: -2 }], {}, { today: TODAY })).toThrow(expect.objectContaining(bad));
    expect(() => rules.planReceipt([{ product_uuid: P1, received_quantity: 'abc' }], {}, { today: TODAY })).toThrow(expect.objectContaining(bad));
    expect(() => rules.planReceipt(ok, { received_date: '2999-01-01' }, { today: TODAY })).toThrow(expect.objectContaining(bad));
    expect(() => rules.planReceipt(ok, { received_date: '2026-02-30' }, { today: TODAY })).toThrow(expect.objectContaining(bad));
    expect(() => rules.planReceipt(ok, { challan_number: 'x'.repeat(101) }, { today: TODAY })).toThrow(expect.objectContaining(bad));
  });
});

// ── Receiving writes a goods received note ──────────────────────────────────
const PO_ROW = { po_uuid: PO, po_number: 'PO-202611-0001', warehouse_uuid: W, supplier_uuid: SUP, status: 'pending' };
function receiveDb({ ordered = 10, already = 0, after = [{ quantity: '10', received_quantity: '4' }] } = {}) {
  return useClient(fakeClient([
    [/^SELECT \* FROM purchasing\.purchase_orders .* FOR UPDATE/, [PO_ROW]],
    [/^SELECT id, quantity, received_quantity FROM purchasing\.purchase_order_items/, (p) => (p[1] === P1
      ? [{ id: 1, quantity: String(ordered), received_quantity: String(already) }] : [])],
    [/^SELECT quantity, received_quantity FROM purchasing\.purchase_order_items/, after],
    [/^UPDATE inventory\.stock/, [{ quantity: '4' }]],
    [/^SELECT COUNT\(\*\) AS cnt FROM purchasing\.goods_receipts/, [{ cnt: '2' }]],
  ]));
}

describe('PurchasingModel.receiveGoods writes the goods received note', () => {
  beforeEach(() => { jest.spyOn(Bookkeeper, 'recordPurchaseReceipt').mockResolvedValue(null); });

  it('numbers the note, records good and rejected quantities, all inside the transaction', async () => {
    const client = receiveDb();
    const res = await PurchasingModel.receiveGoods(S, PO, [{ product_uuid: P1, received_quantity: 4, rejected_quantity: 1, reject_reason: 'ভাঙা' }], U, { challan_number: 'CH-9' });
    expect(res.grn_number).toMatch(/^GRN-\d{6}-0003$/);
    expect(res.grn_uuid).toMatch(/^[0-9a-f-]{36}$/);
    const [header] = client.find(/^INSERT INTO purchasing\.goods_receipts \(/);
    expect(header.params).toEqual([res.grn_uuid, T, B, res.grn_number, PO, SUP, W, TODAY, 'CH-9', null, U]);
    const [line] = client.find(/^INSERT INTO purchasing\.goods_receipt_items/);
    expect(line.params).toEqual([res.grn_uuid, P1, null, 4, 1, 'ভাঙা']);
    const sqls = client.sqls();
    expect(sqls.findIndex((s) => /^INSERT INTO purchasing\.goods_receipts/.test(s))).toBeLessThan(sqls.indexOf('COMMIT'));
  });

  it('puts only the good quantity into stock and onto the order', async () => {
    const client = receiveDb();
    await PurchasingModel.receiveGoods(S, PO, [{ product_uuid: P1, received_quantity: 4, rejected_quantity: 3 }], U);
    expect(client.find(/^UPDATE purchasing\.purchase_order_items SET received_quantity/)[0].params).toEqual([4, 1]);
    expect(client.find(/^INSERT INTO inventory\.stock_movements/)[0].params[4]).toBe(4);
    expect(Bookkeeper.recordPurchaseReceipt).toHaveBeenCalledWith(client, S, expect.objectContaining({
      received: [{ product_uuid: P1, variant_uuid: null, quantity: 4 }], date: TODAY,
    }));
  });

  it('a delivery that is all rejected is noted but moves no stock and books nothing', async () => {
    const client = receiveDb({ after: [{ quantity: '10', received_quantity: '0' }] });
    const res = await PurchasingModel.receiveGoods(S, PO, [{ product_uuid: P1, received_quantity: 0, rejected_quantity: 10 }], U);
    expect(res.new_status).toBe('pending');
    expect(client.find(/^INSERT INTO purchasing\.goods_receipt_items/)).toHaveLength(1);
    expect(client.find(/^INSERT INTO inventory\.stock_movements/)).toHaveLength(0);
    expect(client.find(/^UPDATE purchasing\.purchase_order_items/)).toHaveLength(0);
    expect(Bookkeeper.recordPurchaseReceipt).not.toHaveBeenCalled();
  });

  it('refuses good plus rejected above what is still to come, and writes nothing', async () => {
    const client = receiveDb({ already: 5 });
    await expect(PurchasingModel.receiveGoods(S, PO, [{ product_uuid: P1, received_quantity: 4, rejected_quantity: 2 }], U)).rejects.toMatchObject(bad);
    expect(client.find(/^INSERT INTO purchasing\.goods_receipt/)).toHaveLength(0);
    expect(client.sqls()).toContain('ROLLBACK');
  });

  it('refuses a rejected product that is not on the order', async () => {
    const client = receiveDb();
    await expect(PurchasingModel.receiveGoods(S, PO, [{ product_uuid: P2, rejected_quantity: 1 }], U)).rejects.toMatchObject(bad);
    expect(client.sqls()).toContain('ROLLBACK');
  });
});

describe('GoodsReceiptModel', () => {
  it('lists the notes of this business, with text dates, optionally for one order', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ grn_uuid: 'g', received_total: '4', rejected_total: '1' }] });
    const rows = await GoodsReceiptModel.list(S, { po_uuid: PO });
    const [sql, params] = spy.mock.calls[0];
    expect(sql).toMatch(/received_date::text AS received_date/);
    expect(params.slice(0, 3)).toEqual([T, B, PO]);
    expect(rows[0]).toMatchObject({ received_total: 4, rejected_total: 1 });
  });

  it('answers one note with its lines, or 404', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({ rows: [{ grn_uuid: REQ, grn_number: 'GRN-202611-0001' }] })
      .mockResolvedValueOnce({ rows: [{ product_name: 'চাল', received_quantity: '4.000', rejected_quantity: '0.000' }] });
    const note = await GoodsReceiptModel.get(S, REQ);
    expect(note.items[0]).toMatchObject({ product_name: 'চাল', received_quantity: 4, rejected_quantity: 0 });
    expect(spy.mock.calls[0][1]).toEqual([T, B, REQ]);
    spy.mockResolvedValue({ rows: [] });
    await expect(GoodsReceiptModel.get(S, REQ)).rejects.toMatchObject({ statusCode: 404 });
    await expect(GoodsReceiptModel.get(S, 'nope')).rejects.toMatchObject(bad);
  });
});

// ── Requisitions ────────────────────────────────────────────────────────────
describe('createPurchaseOrder onCreated hook', () => {
  const orderDb = () => useClient(fakeClient([
    [/^SELECT payment_terms_days FROM purchasing\.suppliers/, [{}]],
    [/^SELECT business_uuid FROM inventory\.warehouses/, [{ business_uuid: B }]],
    [/^SELECT product_uuid FROM catalog\.products/, [{ product_uuid: P1 }]],
    [/^SELECT COUNT\(\*\) AS cnt FROM purchasing\.purchase_orders/, [{ cnt: '0' }]],
    [/^INSERT INTO purchasing\.purchase_orders/, [{ po_uuid: PO }]],
  ]));
  const data = { supplier_uuid: SUP, warehouse_uuid: W, items: [{ product_uuid: P1, quantity: 2, unit_cost: 10 }] };

  it('runs inside the order transaction, after the lines are written', async () => {
    const client = orderDb();
    await PurchasingModel.createPurchaseOrder(S, data, U, {
      onCreated: async (c, po) => { c.log.push({ sql: `HOOK ${po.po_uuid}` }); },
    });
    const sqls = client.sqls();
    expect(sqls.indexOf(`HOOK ${PO}`)).toBeGreaterThan(sqls.findIndex((s) => /^INSERT INTO purchasing\.purchase_order_items/.test(s)));
    expect(sqls.indexOf(`HOOK ${PO}`)).toBeLessThan(sqls.indexOf('COMMIT'));
  });

  it('rolls the order back when the hook refuses', async () => {
    const client = orderDb();
    await expect(PurchasingModel.createPurchaseOrder(S, data, U, {
      onCreated: async () => { throw Object.assign(new Error('no'), { statusCode: 409 }); },
    })).rejects.toMatchObject({ statusCode: 409 });
    expect(client.sqls()).toContain('ROLLBACK');
    expect(client.sqls()).not.toContain('COMMIT');
  });
});

describe('PurchaseRequisitionModel.create', () => {
  const db = ({ products = [P1], warehouseBusiness = B, variants = [] } = {}) => useClient(fakeClient([
    [/^SELECT product_uuid FROM catalog\.products/, products.map((p) => ({ product_uuid: p }))],
    [/^SELECT business_uuid FROM inventory\.warehouses/, [{ business_uuid: warehouseBusiness }]],
    [/^SELECT variant_uuid, product_uuid FROM catalog\.product_variants/, variants],
    [/^SELECT COUNT\(\*\) AS cnt FROM purchasing\.requisitions/, [{ cnt: '0' }]],
  ]));

  it('numbers it under a lock and stores the lines for this business', async () => {
    const client = db();
    const res = await PurchaseRequisitionModel.create(S, { items: [{ product_uuid: P1, quantity: 3 }], warehouse_uuid: W, needed_by: '2026-12-01' }, U);
    expect(res).toMatchObject({ status: 'pending' });
    expect(res.requisition_number).toMatch(/^REQ-\d{6}-0001$/);
    const [header] = client.find(/^INSERT INTO purchasing\.requisitions/);
    expect(header.params).toEqual([res.requisition_uuid, T, B, res.requisition_number, W, '2026-12-01', null, U]);
    expect(client.find(/^INSERT INTO purchasing\.requisition_items/)[0].params).toEqual([res.requisition_uuid, P1, null, 3, null]);
    const sqls = client.sqls();
    const lock = sqls.findIndex((s) => /pg_advisory_xact_lock/.test(s));
    expect(lock).toBeGreaterThan(0);
    expect(lock).toBeLessThan(sqls.findIndex((s) => /^SELECT COUNT\(\*\) AS cnt FROM purchasing\.requisitions/.test(s)));
    expect(sqls).toContain('COMMIT');
  });

  it("refuses another business's product, warehouse or a variant of a different product", async () => {
    db({ products: [] });
    await expect(PurchaseRequisitionModel.create(S, { items: [{ product_uuid: P1, quantity: 3 }] }, U)).rejects.toMatchObject(bad);
    db({ warehouseBusiness: 'other' });
    await expect(PurchaseRequisitionModel.create(S, { items: [{ product_uuid: P1, quantity: 3 }], warehouse_uuid: W }, U)).rejects.toMatchObject(bad);
    db({ variants: [{ variant_uuid: V1, product_uuid: P2 }] });
    await expect(PurchaseRequisitionModel.create(S, { items: [{ product_uuid: P1, variant_uuid: V1, quantity: 3 }] }, U)).rejects.toMatchObject(bad);
  });
});

describe('PurchaseRequisitionModel.list and get', () => {
  it('lists this business with who asked and the order it became', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ requisition_uuid: REQ, item_count: '2' }] });
    const rows = await PurchaseRequisitionModel.list(S, { status: 'pending' });
    const [sql, params] = spy.mock.calls[0];
    expect(sql).toMatch(/needed_by::text AS needed_by/);
    expect(sql).toMatch(/po_number/);
    expect(params.slice(0, 3)).toEqual([T, B, 'pending']);
    expect(rows[0].item_count).toBe(2);
  });
  it('answers 404 for an unknown requisition', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    await expect(PurchaseRequisitionModel.get(S, REQ)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('PurchaseRequisitionModel.decide', () => {
  const db = (status) => useClient(fakeClient([
    [/^SELECT status FROM purchasing\.requisitions .* FOR UPDATE/, status ? [{ status }] : []],
  ]));
  it('records who decided, with the reason', async () => {
    const client = db('pending');
    const res = await PurchaseRequisitionModel.decide(S, REQ, 'rejected', { note: 'এখন দরকার নেই' }, U);
    expect(res).toEqual({ requisition_uuid: REQ, status: 'rejected' });
    expect(client.find(/^UPDATE purchasing\.requisitions/)[0].params).toEqual(['rejected', U, 'এখন দরকার নেই', T, B, REQ]);
  });
  it('refuses a second decision and an unknown requisition', async () => {
    const client = db('approved');
    await expect(PurchaseRequisitionModel.decide(S, REQ, 'rejected', {}, U)).rejects.toMatchObject({ statusCode: 409 });
    expect(client.find(/^UPDATE purchasing\.requisitions/)).toHaveLength(0);
    db(null);
    await expect(PurchaseRequisitionModel.decide(S, REQ, 'approved', {}, U)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('PurchaseRequisitionModel.convert', () => {
  const requisition = (status = 'approved') => ({
    requisition_uuid: REQ, requisition_number: 'REQ-202611-0001', status, warehouse_uuid: W,
    items: [{ product_uuid: P1, variant_uuid: null, quantity: 3 }, { product_uuid: P2, variant_uuid: null, quantity: 2 }],
  });
  const body = { supplier_uuid: SUP, items: [{ product_uuid: P1, unit_cost: 100 }, { product_uuid: P2, unit_cost: '50' }] };
  const hookClient = (status) => fakeClient([[/^SELECT status FROM purchasing\.requisitions .* FOR UPDATE/, [{ status }]]]);

  it('makes the order from the approved quantities and marks it converted in the same transaction', async () => {
    jest.spyOn(PurchaseRequisitionModel, 'get').mockResolvedValue(requisition());
    const client = hookClient('approved');
    const create = jest.spyOn(PurchasingModel, 'createPurchaseOrder').mockImplementation(async (scope, data, userId, { onCreated }) => {
      const po = { po_uuid: PO, po_number: 'PO-202611-0009' };
      await onCreated(client, po);
      return po;
    });
    const res = await PurchaseRequisitionModel.convert(S, REQ, { ...body, paid_amount: 500 }, U);
    expect(res).toEqual({ requisition_uuid: REQ, status: 'converted', order: { po_uuid: PO, po_number: 'PO-202611-0009' } });
    const [, data] = create.mock.calls[0];
    expect(data).toMatchObject({ supplier_uuid: SUP, warehouse_uuid: W });
    expect(data.items).toEqual([
      { product_uuid: P1, variant_uuid: null, quantity: 3, unit_cost: 100 },
      { product_uuid: P2, variant_uuid: null, quantity: 2, unit_cost: 50 },
    ]);
    expect(data.paid_amount).toBeUndefined();
    expect(data.notes).toContain('REQ-202611-0001');
    expect(client.find(/^UPDATE purchasing\.requisitions/)[0].params).toEqual([PO, T, B, REQ]);
  });

  it('needs an approved requisition, a cost for every line, and a warehouse', async () => {
    const create = jest.spyOn(PurchasingModel, 'createPurchaseOrder');
    const get = jest.spyOn(PurchaseRequisitionModel, 'get').mockResolvedValue(requisition('pending'));
    await expect(PurchaseRequisitionModel.convert(S, REQ, body, U)).rejects.toMatchObject({ statusCode: 409 });
    get.mockResolvedValue(requisition());
    await expect(PurchaseRequisitionModel.convert(S, REQ, { ...body, items: [body.items[0]] }, U)).rejects.toMatchObject(bad);
    get.mockResolvedValue({ ...requisition(), warehouse_uuid: null });
    await expect(PurchaseRequisitionModel.convert(S, REQ, body, U)).rejects.toMatchObject(bad);
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses inside the transaction when someone else converted it first', async () => {
    jest.spyOn(PurchaseRequisitionModel, 'get').mockResolvedValue(requisition());
    const client = hookClient('converted');
    jest.spyOn(PurchasingModel, 'createPurchaseOrder').mockImplementation(async (scope, data, userId, { onCreated }) => {
      await onCreated(client, { po_uuid: PO });
      return { po_uuid: PO };
    });
    await expect(PurchaseRequisitionModel.convert(S, REQ, body, U)).rejects.toMatchObject({ statusCode: 409 });
    expect(client.find(/^UPDATE purchasing\.requisitions/)).toHaveLength(0);
  });
});

// ── Routes, permissions, migration ──────────────────────────────────────────
describe('requisition and goods receipt routes', () => {
  const owner = () => bearer(USER_A, 'grameen_business_tenant');
  const base = '/api/v1/purchasing';
  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(T);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(B);
  });

  it('lists, creates, decides and converts requisitions for the active business', async () => {
    jest.spyOn(PurchaseRequisitionModel, 'list').mockResolvedValue([]);
    jest.spyOn(PurchaseRequisitionModel, 'get').mockResolvedValue({ requisition_uuid: REQ });
    const create = jest.spyOn(PurchaseRequisitionModel, 'create').mockResolvedValue({ requisition_uuid: REQ });
    const decide = jest.spyOn(PurchaseRequisitionModel, 'decide').mockResolvedValue({ status: 'approved' });
    const convert = jest.spyOn(PurchaseRequisitionModel, 'convert').mockResolvedValue({ status: 'converted' });
    const app = createApp();
    expect((await request(app).get(`${base}/requisitions`).set(owner())).status).toBe(200);
    expect((await request(app).post(`${base}/requisitions`).set(owner()).send({ items: [] })).status).toBe(201);
    expect(create).toHaveBeenCalledWith(S, expect.anything(), U);
    expect((await request(app).get(`${base}/requisitions/${REQ}`).set(owner())).status).toBe(200);
    for (const [action, status] of [['approve', 'approved'], ['reject', 'rejected'], ['cancel', 'cancelled']]) {
      expect((await request(app).post(`${base}/requisitions/${REQ}/${action}`).set(owner()).send({ note: 'n' })).status).toBe(200);
      expect(decide).toHaveBeenLastCalledWith(S, REQ, status, expect.objectContaining({ note: 'n' }), U);
    }
    expect((await request(app).post(`${base}/requisitions/${REQ}/convert`).set(owner()).send({ supplier_uuid: SUP })).status).toBe(201);
    expect(convert).toHaveBeenCalledWith(S, REQ, expect.objectContaining({ supplier_uuid: SUP }), U);
  });

  it('lists and shows goods received notes', async () => {
    const list = jest.spyOn(GoodsReceiptModel, 'list').mockResolvedValue([]);
    const get = jest.spyOn(GoodsReceiptModel, 'get').mockResolvedValue({ grn_uuid: REQ });
    const app = createApp();
    expect((await request(app).get(`${base}/goods-receipts?po_uuid=${PO}`).set(owner())).status).toBe(200);
    expect(list).toHaveBeenCalledWith(S, expect.objectContaining({ po_uuid: PO }));
    expect((await request(app).get(`${base}/goods-receipts/${REQ}`).set(owner())).status).toBe(200);
    expect(get).toHaveBeenCalledWith(S, REQ);
  });

  it('passes the challan number and date of a receipt to the model', async () => {
    const receive = jest.spyOn(PurchasingModel, 'receiveGoods').mockResolvedValue({});
    const items = [{ product_uuid: P1, received_quantity: 1 }];
    await request(createApp()).post(`${base}/purchase-orders/${PO}/receive`).set(owner())
      .send({ items, challan_number: 'CH-1', received_date: TODAY, note: 'x' });
    expect(receive).toHaveBeenCalledWith(S, PO, items, U, expect.objectContaining({ challan_number: 'CH-1', received_date: TODAY, note: 'x' }));
  });

  it('needs a login', async () => {
    expect((await request(createApp()).get(`${base}/requisitions`)).status).toBe(401);
    expect((await request(createApp()).get(`${base}/goods-receipts`)).status).toBe(401);
  });

  it('only someone with approval rights may approve, reject or cancel', () => {
    ['approve', 'reject', 'cancel'].forEach((action) => expect(Permissions.actionOf('purchasing', { method: 'POST', path: `/requisitions/${REQ}/${action}` })).toBe('approve'));
    expect(Permissions.actionOf('purchasing', { method: 'POST', path: `/requisitions/${REQ}/convert` })).toBe('write');
  });
});

describe('migration 019', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'migrations', '019_requisitions_goods_receipts.sql'), 'utf8');
  it('adds requisitions and goods received notes with unique numbers per business', () => {
    ['requisitions', 'requisition_items', 'goods_receipts', 'goods_receipt_items']
      .forEach((table) => expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS purchasing\\.${table} \\(`)));
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS \w+\s+ON purchasing\.requisitions \(tenant_uuid, business_uuid, requisition_number\)/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS \w+\s+ON purchasing\.goods_receipts \(tenant_uuid, business_uuid, grn_number\)/);
  });
  it('is additive and safe to run again', () => {
    expect(sql).not.toMatch(/\bDROP\b|\bDELETE FROM\b|\bTRUNCATE\b/i);
    expect(sql.match(/CREATE TABLE(?! IF NOT EXISTS)/)).toBeNull();
    expect(sql.match(/CREATE (UNIQUE )?INDEX(?! IF NOT EXISTS)/)).toBeNull();
  });
});

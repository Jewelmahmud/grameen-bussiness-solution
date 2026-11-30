/**
 * Advance payments (design 2026-11-28 §1): customer advances on the running due; supplier
 * advances that are later applied to purchase orders without moving money again.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const SafeQuery = require('../src/utils/safeQuery');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const CustomerDuesModel = require('../src/models/CustomerDuesModel');
const SupplierAdvanceModel = require('../src/models/SupplierAdvanceModel');
const PurchasingModel = require('../src/models/PurchasingModel');
const { planCollection } = require('../src/sales/customerDues');
const advanceRules = require('../src/purchasing/advanceRules');
const rules = require('../src/finance/postingRules');
const { ACCOUNT, DEFAULT_ACCOUNTS } = require('../src/finance/defaultChart');
const { aggregateAgeingReport, buildSupplierStatement } = require('../src/finance/ageingRules');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
const SCOPE = { tenantUuid: TENANT_A, businessUuid: BIZ };
const C = '99999999-9999-4999-8999-999999999999';
const S = '88888888-8888-4888-8888-888888888888';
const PO = '66666666-6666-4666-8666-666666666666';
const TODAY = '2026-11-28';

beforeEach(() => {
  jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ);
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
});
afterEach(() => jest.restoreAllMocks());

const useClient = (client) => jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(client));

// ── Customer advance ─────────────────────────────────────────────────────────
describe('planCollection with advance', () => {
  it('accepts more than the due when it is an advance', () => {
    expect(planCollection({ amount: 1500, advance: true }, { due: 1000, today: TODAY }))
      .toEqual({ amount: 1500, method: 'cash', date: TODAY, advance: true });
  });
  it('accepts an advance from a customer who owes nothing', () => {
    expect(planCollection({ amount: 200, advance: true }, { due: 0, today: TODAY }).amount).toBe(200);
    expect(planCollection({ amount: 200, advance: true }, { due: -50, today: TODAY }).amount).toBe(200);
  });
  it('still refuses zero, and refuses overpayment without the advance flag', () => {
    expect(() => planCollection({ amount: 0, advance: true }, { due: 0, today: TODAY })).toThrow();
    expect(() => planCollection({ amount: 1500 }, { due: 1000, today: TODAY })).toThrow(/বেশি/);
    expect(() => planCollection({ amount: 1500, advance: 'false' }, { due: 1000, today: TODAY })).toThrow(/বেশি/);
  });
});

describe('CustomerDuesModel.collect advance', () => {
  it('records the money and returns a negative due as the advance balance', async () => {
    const client = fakeClient([
      [/^SELECT 1 FROM sales\.tenant_customers .* FOR UPDATE/, [{}]],
      [/AS due\b/, [{ due: '100', credit_limit: '0' }]],
      [/FROM finance\.payment_methods/, [{ payment_method_uuid: 'pm-1' }]],
      [/COUNT\(\*\)/, [{ cnt: '0' }]],
      [/^INSERT INTO finance\.payments/, (p) => [{ payment_uuid: 'pay-1', payment_number: p[1] }]],
      [/^SELECT t\.plan_code/, []],
    ]);
    useClient(client);
    const res = await CustomerDuesModel.collect(SCOPE, { customer_uuid: C, amount: 250, advance: true }, USER_A);
    expect(res).toMatchObject({ previous_due: 100, new_due: -150, advance_balance: 150 });
    expect(client.find(/^INSERT INTO finance\.payments/)).toHaveLength(1);
  });
});

describe('CustomerDuesModel.list advance view', () => {
  it('asks for customers whose balance is below zero', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ user_uuid: C, name: 'রহিম', due: '-150' }] });
    const rows = await CustomerDuesModel.list(SCOPE, { advance: true });
    expect(spy.mock.calls[0][0].replace(/\s+/g, ' ')).toMatch(/x\.due <= \$2 ORDER BY due ASC/);
    expect(spy.mock.calls[0][1][1]).toBe(-0.01);
    expect(rows[0]).toMatchObject({ customer_uuid: C, due: -150 });
  });

  it('GET /finance/halkhata?view=advance reports the total advance', async () => {
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    const list = jest.spyOn(CustomerDuesModel, 'list').mockResolvedValue([{ customer_uuid: C, name: 'রহিম', due: -150, credit_limit: 0 }]);
    const res = await request(createApp())
      .get('/api/v1/finance/halkhata?view=advance')
      .set(bearer(USER_A, 'grameen_business_tenant'));
    expect(res.status).toBe(200);
    expect(list.mock.calls[0][1]).toMatchObject({ advance: true });
    expect(res.body.data[0]).toMatchObject({ due: -150, advance: 150 });
    expect(res.body.summary).toMatchObject({ total_advance: 150 });
  });
});

// ── Supplier advance: rules and books ────────────────────────────────────────
describe('advanceRules', () => {
  it('plans an advance with cash and today by default', () => {
    expect(advanceRules.planSupplierAdvance({ amount: '500.005' }, { today: TODAY }))
      .toEqual({ amount: 500.01, method: 'cash', date: TODAY });
  });
  it.each([
    [{ amount: 0 }], [{ amount: -1 }], [{ amount: 'abc' }], [{ amount: 10, method: 'gold' }],
    [{ amount: 10, payment_date: '2026-11-31' }], [{ amount: 10, payment_date: '2026-12-01' }],
    [{ amount: 1e12 }],
  ])('refuses %p with 400', (body) => {
    expect(() => advanceRules.planSupplierAdvance(body, { today: TODAY }))
      .toThrow(expect.objectContaining({ statusCode: 400 }));
  });
  it('applies the smaller of the advance left and what the order owes when no amount is given', () => {
    expect(advanceRules.planAdvanceApplication({}, { available: 300, payable: 1000 })).toEqual({ amount: 300 });
    expect(advanceRules.planAdvanceApplication({}, { available: 900, payable: 200 })).toEqual({ amount: 200 });
  });
  it('refuses to apply more than either, or when there is nothing', () => {
    expect(() => advanceRules.planAdvanceApplication({ amount: 400 }, { available: 300, payable: 1000 })).toThrow(/অগ্রিম/);
    expect(() => advanceRules.planAdvanceApplication({ amount: 250 }, { available: 900, payable: 200 })).toThrow(/বাকি/);
    expect(() => advanceRules.planAdvanceApplication({}, { available: 0, payable: 200 })).toThrow();
    expect(() => advanceRules.planAdvanceApplication({}, { available: 100, payable: 0 })).toThrow();
    expect(() => advanceRules.planAdvanceApplication({ amount: -5 }, { available: 100, payable: 100 })).toThrow();
  });
});

describe('supplier advance books', () => {
  it('chart has the supplier advance asset account', () => {
    expect(DEFAULT_ACCOUNTS.find((a) => a.code === ACCOUNT.SUPPLIER_ADVANCE)).toMatchObject({ type: 'asset' });
    expect(ACCOUNT.SUPPLIER_ADVANCE).toBe('1150');
  });
  it('advance paid: Dr supplier advances / Cr money', () => {
    const e = rules.supplierAdvanceEntry({ number: 'PAY-1', date: TODAY, amount: 500, methodType: 'mobile_banking' });
    expect(e.referenceType).toBe('supplier_advance');
    expect(e.lines).toEqual([
      { code: ACCOUNT.SUPPLIER_ADVANCE, debit: 500, credit: 0 },
      { code: ACCOUNT.MOBILE, debit: 0, credit: 500 },
    ]);
  });
  it('advance applied: Dr payable / Cr supplier advances', () => {
    const e = rules.advanceApplicationEntry({ number: 'PO-1', date: TODAY, amount: 200 });
    expect(e.referenceType).toBe('advance_application');
    expect(e.lines).toEqual([
      { code: ACCOUNT.PAYABLE, debit: 200, credit: 0 },
      { code: ACCOUNT.SUPPLIER_ADVANCE, debit: 0, credit: 200 },
    ]);
    expect(rules.advanceApplicationEntry({ number: 'x', date: TODAY, amount: 0 })).toBeNull();
  });
});

describe('SupplierAdvanceModel.create', () => {
  function db({ supplier = [{ supplier_uuid: S }] } = {}) {
    const client = fakeClient([
      [/FROM purchasing\.suppliers .* FOR UPDATE/, supplier],
      [/FROM finance\.payment_methods/, [{ payment_method_uuid: 'pm-1' }]],
      [/COUNT\(\*\)/, [{ cnt: '4' }]],
      [/^INSERT INTO finance\.payments/, (p) => [{ payment_uuid: 'pay-9', payment_number: p[2] }]],
      [/AS available/, [{ available: '700' }]],
      [/^SELECT t\.plan_code/, []],
    ]);
    useClient(client);
    return client;
  }

  it('writes a paid payment row of type supplier_advance and returns the advance left', async () => {
    const client = db();
    const res = await SupplierAdvanceModel.create(SCOPE, S, { amount: 500, method: 'cash' }, USER_A);
    const ins = client.find(/^INSERT INTO finance\.payments/)[0];
    expect(ins.sql).toMatch(/'paid'/);
    expect(ins.sql).toMatch(/'supplier_advance'/);
    expect(ins.params).toEqual(expect.arrayContaining([TENANT_A, BIZ, S, 500]));
    expect(res).toMatchObject({ supplier_uuid: S, amount: 500, advance_balance: 700 });
    expect(res.payment_number).toMatch(/^PAY-\d{6}-0005$/);
  });

  it('refuses a supplier of another business and writes nothing', async () => {
    const client = db({ supplier: [] });
    await expect(SupplierAdvanceModel.create(SCOPE, S, { amount: 500 }, USER_A)).rejects.toMatchObject({ statusCode: 404 });
    expect(client.find(/^INSERT/)).toHaveLength(0);
  });

  it('refuses a malformed supplier id before touching the database', async () => {
    const spy = jest.spyOn(SafeQuery, 'transaction');
    await expect(SupplierAdvanceModel.create(SCOPE, 'nope', { amount: 5 }, USER_A)).rejects.toMatchObject({ statusCode: 400 });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('SupplierAdvanceModel.apply', () => {
  const order = { po_uuid: PO, po_number: 'PO-202611-0001', supplier_uuid: S, status: 'received', total_amount: '1000', paid_amount: '100' };
  function db({ po = [order], available = '400', returned = '0' } = {}) {
    const client = fakeClient([
      [/FROM purchasing\.purchase_orders .* FOR UPDATE/, po],
      [/FROM purchasing\.suppliers .* FOR UPDATE/, [{ supplier_uuid: S }]],
      [/FROM purchasing\.purchase_returns/, [{ returned }]],
      [/AS available/, [{ available }]],
      [/^INSERT INTO purchasing\.advance_applications/, [{ application_uuid: 'app-1' }]],
      [/^SELECT t\.plan_code/, []],
    ]);
    useClient(client);
    return client;
  }

  it('moves advance onto the order without any new payment row', async () => {
    const client = db();
    const res = await SupplierAdvanceModel.apply(SCOPE, PO, {}, USER_A);
    expect(client.find(/^INSERT INTO finance\.payments/)).toHaveLength(0);
    expect(client.find(/^INSERT INTO purchasing\.advance_applications/)[0].params)
      .toEqual(expect.arrayContaining([TENANT_A, BIZ, S, PO, 400]));
    expect(client.find(/^UPDATE purchasing\.purchase_orders/)[0].params).toEqual(expect.arrayContaining([500, 'partial']));
    expect(res).toMatchObject({ po_uuid: PO, applied: 400, paid_amount: 500, payment_status: 'partial', advance_balance: 0 });
  });

  it('marks the order paid when the advance covers it, counting returned goods', async () => {
    db({ available: '2000', returned: '200' });
    const res = await SupplierAdvanceModel.apply(SCOPE, PO, {}, USER_A);
    expect(res).toMatchObject({ applied: 700, paid_amount: 800, payment_status: 'paid', advance_balance: 1300 });
  });

  it('refuses a cancelled order, a missing order and more than the advance', async () => {
    db({ po: [{ ...order, status: 'cancelled' }] });
    await expect(SupplierAdvanceModel.apply(SCOPE, PO, {}, USER_A)).rejects.toMatchObject({ statusCode: 400 });
    db({ po: [] });
    await expect(SupplierAdvanceModel.apply(SCOPE, PO, {}, USER_A)).rejects.toMatchObject({ statusCode: 404 });
    const client = db({ available: '10' });
    await expect(SupplierAdvanceModel.apply(SCOPE, PO, { amount: 50 }, USER_A)).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^(INSERT|UPDATE)/)).toHaveLength(0);
  });
});

// ── Reports ──────────────────────────────────────────────────────────────────
describe('advances in supplier reports', () => {
  it('keeps a supplier that only has an advance and totals the advances', () => {
    const report = aggregateAgeingReport([{ total: 0, advance: 300 }, { total: 100, advance: 0 }, { total: 0, advance: 0 }]);
    expect(report.items).toHaveLength(2);
    expect(report.totals).toMatchObject({ total: 100, advance: 300 });
  });

  it('an advance lowers the supplier statement balance', () => {
    const st = buildSupplierStatement({
      start: '2026-11-01', end: TODAY,
      events: [
        { date: '2026-11-02', kind: 'supplier_advance', amount: 300, ref: 'PAY-1' },
        { date: '2026-11-05', kind: 'purchase_order', amount: 1000, ref: 'PO-1' },
      ],
    });
    expect(st.lines.map((l) => l.balance)).toEqual([-300, 700]);
  });

  it('supplier balances count applications against their order and show what is left of the advance', async () => {
    jest.spyOn(SafeQuery, 'execute').mockImplementation(async (sql) => {
      const q = sql.replace(/\s+/g, ' ');
      if (/FROM purchasing\.suppliers s/.test(q)) return { rows: [{ supplier_uuid: S, name: 'করিম', opening_balance: '0', created_at: '2026-01-01' }] };
      if (/FROM purchasing\.advance_applications/.test(q)) return { rows: [{ supplier_uuid: S, po_uuid: PO, applied_amount: '400' }] };
      if (/'supplier_advance'/.test(q)) return { rows: [{ supplier_uuid: S, advance_amount: '500' }] };
      if (/FROM purchasing\.purchase_orders po WHERE/.test(q)) return { rows: [{ supplier_uuid: S, po_uuid: PO, date: '2026-11-01', due_date: null, amount: '1000' }] };
      return { rows: [] };
    });
    const report = await PurchasingModel.listSupplierBalances(SCOPE, { asOfDate: TODAY });
    expect(report.items[0]).toMatchObject({ total: 600, advance: 100 });
  });
});

// ── Routes and migration ─────────────────────────────────────────────────────
describe('supplier advance routes', () => {
  const owner = () => bearer(USER_A, 'grameen_business_tenant');
  beforeEach(() => { jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN); });

  it('POST /purchasing/suppliers/:uuid/advances records an advance', async () => {
    const create = jest.spyOn(SupplierAdvanceModel, 'create').mockResolvedValue({ amount: 500 });
    const res = await request(createApp()).post(`/api/v1/purchasing/suppliers/${S}/advances`)
      .set(owner()).send({ amount: 500 });
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledWith(SCOPE, S, expect.objectContaining({ amount: 500 }), USER_A);
  });

  it('GET /purchasing/suppliers/:uuid/advances reads the advance left', async () => {
    const get = jest.spyOn(SupplierAdvanceModel, 'summary').mockResolvedValue({ advance_balance: 5, advances: [] });
    const res = await request(createApp()).get(`/api/v1/purchasing/suppliers/${S}/advances`).set(owner());
    expect(res.status).toBe(200);
    expect(get).toHaveBeenCalledWith(SCOPE, S);
    expect(res.body.data.advance_balance).toBe(5);
  });

  it('POST /purchasing/purchase-orders/:uuid/apply-advance applies it', async () => {
    const apply = jest.spyOn(SupplierAdvanceModel, 'apply').mockResolvedValue({ applied: 100 });
    const res = await request(createApp()).post(`/api/v1/purchasing/purchase-orders/${PO}/apply-advance`)
      .set(owner()).send({ amount: 100 });
    expect(res.status).toBe(200);
    expect(apply).toHaveBeenCalledWith(SCOPE, PO, expect.objectContaining({ amount: 100 }), USER_A);
  });

  it('needs a login', async () => {
    const res = await request(createApp()).post(`/api/v1/purchasing/suppliers/${S}/advances`).send({ amount: 1 });
    expect(res.status).toBe(401);
  });
});

describe('migration 016', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'migrations', '016_supplier_advances.sql'), 'utf8');
  it('is additive, idempotent and keeps applications per business', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS purchasing\.advance_applications/);
    expect(sql).toMatch(/business_uuid UUID NOT NULL/);
    expect(sql).not.toMatch(/\bDROP\b/i);
  });
});

describe('SupplierAdvanceModel.summary', () => {
  it('returns the advance left and the advances paid, dates as text', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockImplementation(async (sql) => {
      if (/AS available/.test(sql)) return { rows: [{ available: '250' }] };
      if (/FROM purchasing\.suppliers/.test(sql)) return { rows: [{ supplier_uuid: S }] };
      return { rows: [{ payment_number: 'PAY-1', payment_date: '2026-11-02', amount: '500', notes: null }] };
    });
    const res = await SupplierAdvanceModel.summary(SCOPE, S);
    expect(res).toEqual({
      supplier_uuid: S, advance_balance: 250,
      advances: [{ payment_number: 'PAY-1', payment_date: '2026-11-02', amount: 500, notes: null }],
    });
    expect(spy.mock.calls.some(([sql]) => /payment_date::text/.test(sql))).toBe(true);
  });

  it('404s for a supplier of another business', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    await expect(SupplierAdvanceModel.summary(SCOPE, S)).rejects.toMatchObject({ statusCode: 404 });
  });
});

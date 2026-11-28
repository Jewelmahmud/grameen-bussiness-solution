/**
 * Late dues in both ageing reports and due dates on both statements (mocked DB).
 * Design: business-frontend/docs/superpowers/specs/2026-11-26-due-dates-payment-terms-design.md
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const CustomerDuesModel = require('../src/models/CustomerDuesModel');
const PurchasingModel = require('../src/models/PurchasingModel');
const { buildDueStatement } = require('../src/sales/customerDues');
const { buildSupplierStatement } = require('../src/finance/ageingRules');
const { TENANT_A } = require('./helpers/auth');

const S = { tenantUuid: TENANT_A, businessUuid: 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0' };
const PARTY = '99999999-9999-4999-8999-999999999999';
const AS_OF = { asOfDate: '2026-11-26' };

beforeEach(() => pool.query.mockReset());

/** Answer each query with the first rule whose pattern matches its SQL. */
function db(rules) {
  const log = [];
  pool.query.mockImplementation(async (sql) => {
    const text = String(sql).replace(/\s+/g, ' ').trim();
    log.push(text);
    const rule = rules.find(([re]) => re.test(text));
    return { rows: rule ? rule[1] : [] };
  });
  return { find: (re) => log.find((sql) => re.test(sql)) };
}

const charge = (id, key, date, due, amount) => ({ [key]: PARTY, id, date, due_date: due, amount });

describe('customer ageing: what is late', () => {
  const orders = [
    { ...charge('a', 'customer_uuid', '2026-09-01', '2026-09-15', '100'), order_uuid: 'a' },
    { ...charge('b', 'customer_uuid', '2026-11-20', '2026-11-25', '200'), order_uuid: 'b' },
  ];
  const report = ({ returns = [], payments = [] }) => {
    const log = db([
      [/FROM sales\.tenant_customers tc/, [{ user_uuid: PARTY, name: 'রহিম', opening_due: '0' }]],
      [/FROM sales\.returns r/, returns],
      [/FROM sales\.orders o/, orders],
      [/FROM finance\.payments p/, payments],
    ]);
    return CustomerDuesModel.ageingReport(S, AS_OF).then((r) => ({ ...r, log }));
  };

  it('a return reduces its own sale, so the older sale stays late', async () => {
    const r = await report({ returns: [{ customer_uuid: PARTY, order_uuid: 'b', refund_amount: '200' }] });
    expect(r.items[0]).toMatchObject({ total: 100, overdue: 100, oldest_due_date: '2026-09-15' });
    expect(r.totals.overdue).toBe(100);
    expect(r.log.find(/FROM sales\.returns r/)).toMatch(/GROUP BY o\.customer_uuid, o\.order_uuid/);
    expect(r.log.find(/o\.due_amount AS amount/)).toMatch(/o\.order_uuid.*o\.due_date::text AS due_date/);
  });

  it('an untied collection pays the oldest sale first', async () => {
    const r = await report({ payments: [{ customer_uuid: PARTY, paid_amount: '100' }] });
    expect(r.items[0]).toMatchObject({ total: 200, overdue: 200, oldest_due_date: '2026-11-25' });
  });
});

describe('supplier ageing: what is late', () => {
  const orders = [
    { ...charge('a', 'supplier_uuid', '2026-09-01', '2026-09-15', '100'), po_uuid: 'a' },
    { ...charge('b', 'supplier_uuid', '2026-11-20', '2026-11-25', '200'), po_uuid: 'b' },
  ];
  const report = ({ returns = [], payments = [] }) => {
    const log = db([
      [/FROM purchasing\.suppliers s/, [{ supplier_uuid: PARTY, name: 'সরবরাহকারী', opening_balance: '0' }]],
      [/FROM finance\.payments p/, payments],
      [/FROM purchasing\.purchase_returns pr/, returns],
      [/FROM purchasing\.purchase_orders po/, orders],
    ]);
    return PurchasingModel.listSupplierBalances(S, AS_OF).then((r) => ({ ...r, log }));
  };

  it('a payment reduces its own order, so the older order stays late', async () => {
    const r = await report({ payments: [{ supplier_uuid: PARTY, po_uuid: 'b', paid_amount: '200' }] });
    expect(r.items[0]).toMatchObject({ total: 100, overdue: 100, oldest_due_date: '2026-09-15' });
    expect(r.totals.overdue).toBe(100);
    expect(r.log.find(/FROM finance\.payments p/)).toMatch(/p\.reference_uuid AS po_uuid.*GROUP BY .*p\.reference_uuid/);
    expect(r.log.find(/po\.total_amount AS amount/)).toMatch(/po\.po_uuid.*po\.due_date::text AS due_date/);
  });

  it('a return reduces its own order too', async () => {
    const r = await report({ returns: [{ supplier_uuid: PARTY, po_uuid: 'b', return_amount: '150' }] });
    expect(r.items[0]).toMatchObject({ total: 150, overdue: 150 });
    expect(r.items[0].days_61_90).toBe(100);
    expect(r.items[0].current).toBe(50);
    expect(r.log.find(/FROM purchasing\.purchase_returns pr/)).toMatch(/pr\.po_uuid.*GROUP BY pr\.supplier_uuid, pr\.po_uuid/);
  });
});

describe('statements carry due dates', () => {
  const range = { start: '2026-11-01', end: '2026-11-30' };

  it('on charge lines only', () => {
    const customer = buildDueStatement({
      ...range,
      events: [
        { date: '2026-11-02', kind: 'credit_sale', amount: 100, ref: 'S-1', due_date: '2026-11-09' },
        { date: '2026-11-03', kind: 'credit_sale', amount: 50, ref: 'S-2', due_date: null },
        { date: '2026-11-04', kind: 'collection', amount: 10, ref: 'P-1', due_date: null },
      ],
    });
    expect(customer.lines[0].due_date).toBe('2026-11-09');
    expect(customer.lines[1]).not.toHaveProperty('due_date');
    expect(customer.lines[2]).not.toHaveProperty('due_date');

    const supplier = buildSupplierStatement({
      ...range,
      events: [
        { date: '2026-11-02', kind: 'purchase_order', amount: 100, ref: 'PO-1', due_date: '2026-11-09' },
        { date: '2026-11-03', kind: 'supplier_payment', amount: 10, ref: 'PAY-1', due_date: null },
      ],
    });
    expect(supplier.lines[0].due_date).toBe('2026-11-09');
    expect(supplier.lines[1]).not.toHaveProperty('due_date');
  });

  it('selects the due date in every branch of both statement queries', async () => {
    const log = db([
      [/tc\.opening_due, tc\.credit_limit FROM sales\.tenant_customers/, [{ user_uuid: PARTY, opening_due: '0' }]],
      [/SELECT supplier_uuid, name/, [{ supplier_uuid: PARTY, opening_balance: '0' }]],
    ]);
    await CustomerDuesModel.statement(S, PARTY, range);
    await PurchasingModel.getSupplierStatement(S, PARTY, range);
    const customer = log.find(/'credit_sale' AS kind/);
    expect(customer).toMatch(/o\.due_date::text AS due_date/);
    expect(customer.match(/NULL::text/g)).toHaveLength(2);
    const supplier = log.find(/'purchase_order' AS kind/);
    expect(supplier).toMatch(/po\.due_date::text AS due_date/);
    expect(supplier.match(/NULL::text/g)).toHaveLength(4); // returns, debit notes, order payments, supplier advances
  });
});

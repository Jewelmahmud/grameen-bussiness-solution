/**
 * Payment terms on customers (per business) and suppliers (mocked DB).
 * Design: business-frontend/docs/superpowers/specs/2026-11-26-due-dates-payment-terms-design.md
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const CustomerModel = require('../src/models/CustomerModel');
const PurchasingModel = require('../src/models/PurchasingModel');
const { fakeClient } = require('./helpers/fakeClient');
const { TENANT_A } = require('./helpers/auth');

const S = { tenantUuid: TENANT_A, businessUuid: 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0' };
const CUSTOMER = '99999999-9999-4999-8999-999999999999';
const SUPPLIER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

beforeEach(() => { pool.connect.mockReset(); pool.query.mockReset(); });

function customerDb() {
  const client = fakeClient([
    [/^SELECT 1 FROM sales\.tenant_customers/, [{}]],
    [/^SELECT COUNT/, [{ cnt: '0' }]],
    [/^SELECT c\.user_uuid/, [{ user_uuid: CUSTOMER }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}
const link = (client) => client.find(/^INSERT INTO sales\.tenant_customers/)[0];
const termUpdates = (client) => client.find(/^UPDATE sales\.tenant_customers SET [^;]*payment_terms_days =/);

describe('customer payment terms', () => {
  it('stores the term of a new customer', async () => {
    const client = customerDb();
    await CustomerModel.createCustomer(S, { name: 'রহিম', payment_terms_days: '15' });
    expect(link(client).sql).toMatch(/payment_terms_days/);
    expect(link(client).params).toContain(15);
  });

  it('stores no term when none is sent', async () => {
    const client = customerDb();
    await CustomerModel.createCustomer(S, { name: 'রহিম', credit_limit: 500, opening_due: 20 });
    expect(link(client).sql).toMatch(/payment_terms_days/);
    expect(link(client).params[link(client).params.length - 1]).toBeNull();
  });

  it.each(['', null])('clears the term when %p is sent', async (value) => {
    const client = customerDb();
    await CustomerModel.updateCustomer(S, CUSTOMER, { payment_terms_days: value });
    expect(termUpdates(client)).toHaveLength(1);
    expect(termUpdates(client)[0].params[0]).toBeNull();
    expect(termUpdates(client)[0].params.slice(1)).toEqual([S.tenantUuid, CUSTOMER, S.businessUuid]);
  });

  it('keeps the term when an update does not mention it', async () => {
    const client = customerDb();
    await CustomerModel.updateCustomer(S, CUSTOMER, { credit_limit: 5 });
    expect(termUpdates(client)).toHaveLength(0);
    expect(client.find(/^UPDATE sales\.tenant_customers SET credit_limit/)).toHaveLength(1);
  });

  it('refuses a term over 365 days and writes nothing', async () => {
    const client = customerDb();
    await expect(CustomerModel.createCustomer(S, { name: 'x', payment_terms_days: 366 })).rejects.toMatchObject({ statusCode: 400 });
    await expect(CustomerModel.updateCustomer(S, CUSTOMER, { payment_terms_days: 366 })).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^(INSERT|UPDATE)/)).toHaveLength(0);
  });

  it('returns the term with each customer', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await CustomerModel.listCustomers(S);
    expect(String(pool.query.mock.calls[0][0])).toMatch(/tc\.payment_terms_days/);
  });
});

describe('supplier payment terms', () => {
  const answer = () => pool.query.mockResolvedValue({ rows: [{ supplier_uuid: SUPPLIER }] });
  const lastCall = () => {
    const [sql, params] = pool.query.mock.calls[pool.query.mock.calls.length - 1];
    return { sql: String(sql).replace(/\s+/g, ' '), params };
  };

  it('stores the term of a new supplier', async () => {
    answer();
    await PurchasingModel.createSupplier(S, { name: 'x', phone: '01700000000', payment_terms_days: 30 });
    expect(lastCall().sql).toMatch(/INSERT INTO purchasing\.suppliers .*payment_terms_days/);
    expect(lastCall().params[lastCall().params.length - 1]).toBe(30);
  });

  it('changes and clears the term', async () => {
    answer();
    await PurchasingModel.updateSupplier(S, SUPPLIER, { payment_terms_days: '7' });
    expect(lastCall().sql).toMatch(/payment_terms_days = \$4/);
    expect(lastCall().params[3]).toBe(7);
    await PurchasingModel.updateSupplier(S, SUPPLIER, { payment_terms_days: null });
    expect(lastCall().params[3]).toBeNull();
  });

  it('keeps the term when an update does not mention it', async () => {
    answer();
    await PurchasingModel.updateSupplier(S, SUPPLIER, { name: 'y' });
    expect(lastCall().sql).not.toMatch(/payment_terms_days =/);
  });

  it('refuses a term over 365 days and writes nothing', async () => {
    answer();
    await expect(PurchasingModel.createSupplier(S, { name: 'x', phone: '01700000000', payment_terms_days: 366 }))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(PurchasingModel.updateSupplier(S, SUPPLIER, { payment_terms_days: 366 }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('returns the term in the supplier list', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await PurchasingModel.listSuppliers(S);
    expect(lastCall().sql).toMatch(/s\.payment_terms_days/);
  });
});

// The Contacts page lists suppliers (it did not before), so editing and deleting them is now reachable.
describe('suppliers edited or deleted from the Contacts page', () => {
  const sqls = () => pool.query.mock.calls.map((c) => String(c[0]).replace(/\s+/g, ' ').trim());

  it('lists the address, so saving an edit cannot blank it', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await PurchasingModel.listSuppliers(S);
    expect(sqls()[0]).toMatch(/s\.address/);
  });

  it('deletes only a supplier without purchase orders or an opening balance, in one statement', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 1 });
    await PurchasingModel.deleteSupplier(S, SUPPLIER);
    expect(sqls()).toHaveLength(1);
    expect(sqls()[0]).toMatch(/^DELETE FROM purchasing\.suppliers s .*COALESCE\(s\.opening_balance, 0\) = 0 .*NOT EXISTS \(SELECT 1 FROM purchasing\.purchase_orders po/);
  });

  it('refuses with 409 when the supplier has orders or a balance', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{}], rowCount: 1 });
    await expect(PurchasingModel.deleteSupplier(S, SUPPLIER)).rejects.toMatchObject({ statusCode: 409 });
    expect(sqls()[1]).toMatch(/^SELECT 1 FROM purchasing\.suppliers/);
  });

  it('still answers 404 for an unknown supplier', async () => {
    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await expect(PurchasingModel.deleteSupplier(S, SUPPLIER)).rejects.toMatchObject({ statusCode: 404 });
  });
});

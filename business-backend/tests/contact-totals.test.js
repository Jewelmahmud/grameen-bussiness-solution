/**
 * The contact list showed 0 orders and ৳0 for everyone: the API never sent the totals. They are
 * counted from the business's own sales (customers) and purchase orders (suppliers).
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const SafeQuery = require('../src/utils/safeQuery');
const CustomerModel = require('../src/models/CustomerModel');
const PurchasingModel = require('../src/models/PurchasingModel');

const S = { tenantUuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', businessUuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };
const flat = (sql) => sql.replace(/\s+/g, ' ');
afterEach(() => jest.restoreAllMocks());

it('counts each customer\'s real sales in this business, without cancelled ones and unsold documents', async () => {
  const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ user_uuid: 'u', total_orders: '2', total_amount: '350.50' }] });
  const rows = await CustomerModel.listCustomers(S, {});
  const sql = flat(spy.mock.calls[0][0]);
  expect(sql).toMatch(/COUNT\(\*\) FROM sales\.orders o WHERE o\.tenant_uuid = tc\.tenant_uuid AND o\.business_uuid = tc\.business_uuid AND o\.customer_uuid = tc\.user_uuid AND o\.status <> 'cancelled' AND COALESCE\(o\.sale_type, 'pos'\) NOT IN \('quotation', 'proforma', 'sales_order'\)\) AS total_orders/);
  expect(sql).toMatch(/SUM\(o\.total_amount\).*AS total_amount/);
  expect(rows[0]).toMatchObject({ total_orders: 2, total_amount: 350.5 });
});

it('counts each supplier\'s purchase orders in this business, without cancelled ones', async () => {
  const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ supplier_uuid: 's', total_orders: '3', total_amount: '900.00' }] });
  const rows = await PurchasingModel.listSuppliers(S, {});
  const sql = flat(spy.mock.calls[0][0]);
  expect(sql).toMatch(/COUNT\(\*\) FROM purchasing\.purchase_orders po WHERE po\.tenant_uuid = s\.tenant_uuid AND po\.business_uuid = s\.business_uuid AND po\.supplier_uuid = s\.supplier_uuid AND po\.status <> 'cancelled'\) AS total_orders/);
  expect(sql).toMatch(/SUM\(po\.total_amount\).*AS total_amount/);
  expect(rows[0]).toMatchObject({ total_orders: 3, total_amount: 900 });
});

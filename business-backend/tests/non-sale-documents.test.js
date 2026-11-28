/**
 * Quotations and proformas live in sales.orders with nothing paid, so due_amount equals their total.
 * They are offers, not sales: they must never count as money a customer owes or has bought.
 * (Found 2026-11-28: on the real schema a quotation raised the customer's due.)
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const SafeQuery = require('../src/utils/safeQuery');
const CustomerDuesModel = require('../src/models/CustomerDuesModel');
const CustomerModel = require('../src/models/CustomerModel');
const { isSaleSql } = require('../src/sales/salesDocRules');

const S = { tenantUuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', businessUuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const RULE = "COALESCE(o.sale_type, 'pos') NOT IN ('quotation', 'proforma', 'sales_order')";
const flat = (sql) => String(sql).replace(/\s+/g, ' ');
const queries = (spy) => spy.mock.calls.map(([sql]) => flat(sql));
/** Every part of a query that adds up what orders still owe also leaves out non-sales. */
const owingParts = (sql) => sql.split(/UNION ALL/).filter((p) => /(SUM\(o\.due_amount\)|o\.due_amount AS amount|o\.due_amount > 0 AND o\.order_date)/.test(p));
afterEach(() => jest.restoreAllMocks());

it('names the document types that are not sales in one place', () => {
  expect(isSaleSql('o')).toBe(RULE);
});

it('leaves them out of the amount a customer owes (list, credit limit and owner summary)', () => {
  expect(flat(CustomerDuesModel.dueExpression('tc'))).toContain(
    `SELECT SUM(o.due_amount) FROM sales.orders o WHERE o.tenant_uuid = tc.tenant_uuid AND o.business_uuid = tc.business_uuid AND o.customer_uuid = tc.user_uuid AND o.status <> 'cancelled' AND ${RULE}`,
  );
});

it('leaves them out of a customer statement', async () => {
  const spy = jest.spyOn(SafeQuery, 'execute')
    .mockResolvedValueOnce({ rows: [{ name: 'করিম', phone: '017', opening_due: 0 }] })
    .mockResolvedValue({ rows: [] });
  await CustomerDuesModel.statement(S, C, {});
  const parts = queries(spy).flatMap(owingParts).filter((p) => /credit_sale/.test(p));
  expect(parts).toHaveLength(1);
  expect(parts[0]).toContain(RULE);
});

it('leaves them out of the ageing report', async () => {
  const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
  await CustomerDuesModel.ageingReport(S, {});
  const [charges] = queries(spy).filter((s) => /o\.due_amount AS amount/.test(s));
  expect(charges).toContain(RULE);
});

it('leaves them out of what a customer has bought', async () => {
  const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
  await CustomerModel.getPurchaseHistory(S, C);
  expect(queries(spy)[0]).toContain(RULE);
});

/**
 * Phase 5 S1: quotations, proformas and sales orders are offers. No sales, VAT, shift or report figure
 * counts them, they cannot be returned, re-statused or deducted from stock like a sale, and the till
 * cannot create one.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const SafeQuery = require('../src/utils/safeQuery');
const { NON_SALE_TYPES, isSaleSql, isSaleType } = require('../src/sales/salesDocRules');
const SaleModel = require('../src/models/SaleModel');
const VatModel = require('../src/models/VatModel');
const PosSessionModel = require('../src/models/PosSessionModel');
const ReportModel = require('../src/models/ReportModel');
const ReturnModel = require('../src/models/ReturnModel');
const { fakeClient } = require('./helpers/fakeClient');

const S = { tenantUuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', businessUuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };
const ORDER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PROD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const LIST = "NOT IN ('quotation', 'proforma', 'sales_order')";
const flat = (sql) => String(sql).replace(/\s+/g, ' ');
const sqls = (mock) => mock.mock.calls.map(([sql]) => flat(sql));
const orderQueries = (list) => list.filter((s) => /sales\.orders/.test(s));

afterEach(() => jest.restoreAllMocks());

it('lists sales orders with the other documents that are not sales', () => {
  expect(NON_SALE_TYPES).toEqual(['quotation', 'proforma', 'sales_order']);
  expect(isSaleSql('o')).toBe(`COALESCE(o.sale_type, 'pos') ${LIST}`);
  expect(isSaleSql('')).toBe(`COALESCE(sale_type, 'pos') ${LIST}`);
  expect(isSaleType('pos')).toBe(true);
  expect(isSaleType('sales_order')).toBe(false);
});

it('leaves them out of the sales list, which also names the salesperson', async () => {
  pool.query.mockResolvedValue({ rows: [] });
  await SaleModel.listOrders({ ...S });
  const [sql] = sqls(pool.query);
  expect(sql).toContain(`COALESCE(o.sale_type, 'pos') ${LIST}`);
  expect(sql).toContain('o.salesperson_name');
});

it('leaves them out of the VAT summary', async () => {
  const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
  await VatModel.getVatSummary(S, { start: '2026-11-01', end: '2026-11-30' });
  const queries = orderQueries(sqls(spy));
  expect(queries.length).toBeGreaterThanOrEqual(2);
  queries.forEach((q) => expect(q).toContain(LIST));
});

it('leaves them out of a shift report', async () => {
  const executor = { query: jest.fn().mockResolvedValue({ rows: [] }) };
  await PosSessionModel._loadSessionOrders(executor, S, { session_uuid: ORDER, user_uuid: ORDER, opening_time: '2026-11-28' });
  expect(sqls(executor.query)[0]).toContain(LIST);
});

it('leaves them out of the dashboard, branch and profit reports', async () => {
  pool.query.mockResolvedValue({ rows: [{}] });
  await ReportModel.getDashboard(S);
  const recent = sqls(pool.query).find((s) => /ORDER BY o\.created_at DESC LIMIT/.test(s));
  expect(recent).toContain(LIST);

  pool.query.mockClear();
  await ReportModel.getBranchComparison(S, {});
  orderQueries(sqls(pool.query)).forEach((q) => expect(q).toContain(LIST));
});

it('refuses a sale return against a document that is not a sale', async () => {
  const client = fakeClient([
    [/FROM sales\.orders/, [{ order_uuid: ORDER, status: 'confirmed', sale_type: 'quotation' }]],
  ]);
  pool.connect.mockResolvedValue(client);
  await expect(ReturnModel.create({ ...S, orderUuid: ORDER, items: [{ order_item_id: 1, quantity: 1 }] }))
    .rejects.toMatchObject({ statusCode: 400 });
  expect(client.find(/INSERT/)).toHaveLength(0);
});

it('changes the status only of a real sale', async () => {
  pool.query.mockResolvedValue({ rows: [] });
  await SaleModel.updateOrderStatus(S, ORDER, 'completed');
  expect(sqls(pool.query)[0]).toContain(`COALESCE(sale_type, 'pos') ${LIST}`);
});

it('never deducts stock for a document that is not a sale', async () => {
  jest.spyOn(SaleModel, 'getOrderByUuid').mockResolvedValue({
    order_uuid: ORDER, sale_type: 'sales_order', warehouse_uuid: PROD, items: [{ product_uuid: PROD, quantity: 1 }],
  });
  await expect(SaleModel.deductInventoryForOrder(S, ORDER)).rejects.toMatchObject({ statusCode: 400 });
  expect(pool.connect).not.toHaveBeenCalled();
});

it('does not let the till create a quotation, proforma or sales order', async () => {
  pool.connect.mockClear();
  for (const saleType of NON_SALE_TYPES) {
    // eslint-disable-next-line no-await-in-loop
    await expect(SaleModel.createOrder({ ...S, saleType, items: [{ product_uuid: PROD, quantity: 1, unit_price: 10 }] }))
      .rejects.toMatchObject({ statusCode: 400 });
  }
  expect(pool.connect).not.toHaveBeenCalled();
});

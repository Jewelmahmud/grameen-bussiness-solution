/**
 * The sales lists showed every sale as a cash walk-in: the API never sent the payment method or the
 * customer's name.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const SaleModel = require('../src/models/SaleModel');

const S = { tenantUuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', businessUuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };

it('sends how each sale was paid and who bought it', async () => {
  pool.query.mockResolvedValue({ rows: [] });
  await SaleModel.listOrders(S);
  const sql = String(pool.query.mock.calls[0][0]).replace(/\s+/g, ' ');
  expect(sql).toMatch(/o\.payment_method/);
  expect(sql).toMatch(/NULLIF\(concat_ws\(' ', uc\.first_name, uc\.last_name\), ''\) AS customer_name/);
  expect(sql).toMatch(/uc\.phone AS customer_phone/);
  expect(sql).toMatch(/LEFT JOIN core\.user_cache uc ON uc\.user_uuid = o\.customer_uuid/);
  expect(sql).toMatch(/GROUP BY o\.id, uc\.first_name, uc\.last_name, uc\.phone/);
});

it('sends the sale date as the plain day, so no time zone can move it', async () => {
  pool.query.mockReset();
  pool.query.mockResolvedValue({ rows: [] });
  await SaleModel.listOrders(S);
  const sql = String(pool.query.mock.calls[0][0]).replace(/\s+/g, ' ');
  expect(sql).toContain('o.order_date::text AS order_date');
});

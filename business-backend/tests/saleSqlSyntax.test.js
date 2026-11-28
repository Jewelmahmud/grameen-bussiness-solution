jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const SaleModel = require('../src/models/SaleModel');
const { fakeClient } = require('./helpers/fakeClient');

// Postgres rejects a sort direction inside parentheses: ORDER BY (col DESC NULLS LAST) is a syntax error.
const BAD_ORDER_BY = /ORDER BY \(\s*\w+\s+(ASC|DESC)/i;

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BIZ_T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S_T = { tenantUuid: T, businessUuid: BIZ_T };
const P = 'cccccccc-cccc-4ccc-8ccc-000000000001';

describe('SaleModel SQL is valid Postgres', () => {
  it('createOrder warehouse lookup has no parenthesised sort direction', async () => {
    const client = fakeClient([
      [/FROM catalog\.products WHERE tenant_uuid = \$1 AND business_uuid = \$3 AND product_uuid = ANY\(\$2\)/, (p) => p[1].map((id) => ({ product_uuid: id, has_warranty: false, warranty_period: null, warranty_type: null, requires_serial: false }))],
      [/^INSERT INTO sales\.orders/, [{ order_uuid: 'o', order_date: '2026-11-19' }]],
    ]);
    pool.connect.mockResolvedValue(client);
    await SaleModel.createOrder({ tenantUuid: T, businessUuid: BIZ_T, items: [{ productId: P, quantity: 1, unitPrice: 1 }] });
    client.sqls().forEach((sql) => expect(sql).not.toMatch(BAD_ORDER_BY));
  });

  it('getPrimaryWarehouseUuid has no parenthesised sort direction', async () => {
    pool.query.mockReset();
    pool.query.mockResolvedValue({ rows: [] });
    await SaleModel.getPrimaryWarehouseUuid(S_T);
    expect(pool.query.mock.calls[0][0]).not.toMatch(BAD_ORDER_BY);
  });
});

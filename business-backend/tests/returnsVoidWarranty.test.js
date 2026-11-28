jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const ReturnModel = require('../src/models/ReturnModel');
const { fakeClient } = require('./helpers/fakeClient');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BIZ_T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S_T = { tenantUuid: T, businessUuid: BIZ_T };
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const W = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const O = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const R = '99999999-0000-4000-8000-000000000001';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const P2 = 'cccccccc-cccc-4ccc-8ccc-000000000002';

function db(returnItems) {
  const client = fakeClient([
    [/^SELECT r\.\* FROM sales\.returns r .* FOR UPDATE/, [{ return_uuid: R, order_uuid: O, warehouse_uuid: W, status: 'pending' }]],
    [/^SELECT business_uuid FROM sales\.orders/, [{ business_uuid: B }]],
    [/^SELECT product_uuid, quantity, condition FROM sales\.return_items/, returnItems],
    [/^UPDATE inventory\.stock/, [{ quantity: '9' }]],
    [/^UPDATE sales\.returns/, [{ return_uuid: R, status: 'approved' }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}

beforeEach(() => pool.connect.mockReset());

describe('approving a return voids the returned units\' warranties', () => {
  it('voids one active warranty per returned unit of that sale and product, damaged ones too', async () => {
    const client = db([
      { product_uuid: P1, quantity: '2.000', condition: 'good' },
      { product_uuid: P2, quantity: '1.000', condition: 'damaged' },
    ]);
    await ReturnModel.approve({ tenantUuid: T, businessUuid: BIZ_T, returnUuid: R });
    const voids = client.find(/^UPDATE warranty\.warranties SET status = 'void'/);
    expect(voids).toHaveLength(2);
    expect(voids[0].sql).toMatch(/tenant_uuid = \$1 AND order_uuid = \$2 AND product_uuid = \$3 AND status = 'active'/);
    expect(voids[0].sql).toMatch(/LIMIT \$4/);
    expect(voids[0].params).toEqual([T, O, P1, 2]);
    expect(voids[1].params).toEqual([T, O, P2, 1]);
    expect(client.sqls()).toContain('COMMIT');
  });
});

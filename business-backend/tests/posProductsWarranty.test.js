jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const SaleModel = require('../src/models/SaleModel');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BIZ_T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S_T = { tenantUuid: T, businessUuid: BIZ_T };

beforeEach(() => {
  pool.query.mockReset();
  pool.query.mockResolvedValue({ rows: [] });
});

describe('POS product queries carry warranty and serial flags', () => {
  it.each([
    ['list', () => SaleModel.getPosProductsWithStock({ tenantUuid: T, businessUuid: BIZ_T })],
    ['barcode', () => SaleModel.getPosProductByBarcode(S_T, '8901')],
  ])('%s selects has_warranty, warranty_period, warranty_type and requires_serial', async (_n, run) => {
    await run();
    const sql = pool.query.mock.calls[0][0];
    ['p.has_warranty', 'p.warranty_period', 'p.warranty_type', 'p.requires_serial'].forEach((c) => expect(sql).toContain(c));
  });
});

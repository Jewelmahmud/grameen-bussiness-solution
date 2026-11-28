/**
 * Phase 5 S7: the header search opens the right page, so a found document says what kind it is.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const ReportModel = require('../src/models/ReportModel');
const { TENANT_A } = require('./helpers/auth');

const SCOPE = { tenantUuid: TENANT_A, businessUuid: 'b1111111-1111-4111-8111-111111111111' };

beforeEach(() => {
  pool.query.mockReset();
  pool.query.mockResolvedValue({ rows: [] });
});

it('says whether a found order is a sale, a quotation, a proforma or a sales order', async () => {
  await ReportModel.globalSearch(SCOPE, 'PRO');
  const orders = pool.query.mock.calls.map(([sql]) => String(sql).replace(/\s+/g, ' ')).find((sql) => /FROM sales\.orders/.test(sql));
  expect(orders).toContain("COALESCE(sale_type, 'pos') AS sale_type");
  expect(orders).toContain('tenant_uuid = $1 AND business_uuid = $2');
});

it('treats % and _ typed by the user as ordinary characters', async () => {
  await ReportModel.globalSearch(SCOPE, '50%_');
  expect(pool.query.mock.calls[0][1][2]).toBe('%50\\%\\_%');
});

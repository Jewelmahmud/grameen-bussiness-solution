jest.mock('../src/config/database', () => require('./helpers/noDb'));
jest.mock('../src/utils/safeQuery', () => ({ execute: jest.fn() }));

const SafeQuery = require('../src/utils/safeQuery');
const VariantModel = require('../src/models/VariantModel');

const TENANT = '11111111-1111-4111-8111-111111111111';
const PRODUCT = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  SafeQuery.execute.mockReset();
  SafeQuery.execute
    .mockResolvedValueOnce({ rows: [{ product_uuid: PRODUCT }] }) // ownership check
    .mockResolvedValueOnce({ rows: [] });                         // variant list
});

const listCall = () => SafeQuery.execute.mock.calls[1];

describe('VariantModel.listVariants is_active filter', () => {
  it.each([['true', true], ['false', false]])('filters by is_active=%s from the query string', async (raw, expected) => {
    await VariantModel.listVariants(TENANT, PRODUCT, { is_active: raw });
    const [sql, params] = listCall();
    expect(sql).toMatch(/v\.is_active = \$2/);
    expect(params).toEqual([PRODUCT, expected]);
  });

  it('does not filter when is_active is absent', async () => {
    await VariantModel.listVariants(TENANT, PRODUCT, {});
    const [sql, params] = listCall();
    expect(sql).not.toMatch(/is_active =/);
    expect(params).toEqual([PRODUCT]);
  });
});

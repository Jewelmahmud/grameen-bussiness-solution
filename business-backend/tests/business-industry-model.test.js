jest.mock('../src/config/database', () => require('./helpers/noDb'));

const SafeQuery = require('../src/utils/safeQuery');
const BusinessIndustryModel = jest.requireActual('../src/models/BusinessIndustryModel');

const TENANT = '11111111-1111-4111-8111-111111111111';
const BIZ = '22222222-2222-4222-8222-222222222222';

const row = (over = {}) => ({
  business_uuid: BIZ, sub_industry_id: 'pharmacy_medical_retail',
  default_packs: ['pos_retail_operations', 'batch_serial_expiry'], extra_packs: [], ...over,
});

let exec;
beforeEach(() => { exec = jest.spyOn(SafeQuery, 'execute'); });
afterEach(() => jest.restoreAllMocks());

describe('BusinessIndustryModel.forRequest', () => {
  it('returns the sub-industry and the union of default and extra packs', async () => {
    exec.mockResolvedValue({ rows: [row({ extra_packs: ['hr_payroll_attendance', 'batch_serial_expiry'] })] });
    await expect(BusinessIndustryModel.forRequest(TENANT, BIZ)).resolves.toEqual({
      businessUuid: BIZ, subIndustryId: 'pharmacy_medical_retail',
      packIds: ['pos_retail_operations', 'batch_serial_expiry', 'hr_payroll_attendance'],
    });
  });

  it('adds the enabled packs of the business itself to the packs of its type', async () => {
    exec.mockResolvedValue({ rows: [row({ default_packs: ['a'], extra_packs: ['b'], business_packs: ['c', 'a'] })] });
    expect((await BusinessIndustryModel.forRequest(TENANT, BIZ)).packIds).toEqual(['a', 'b', 'c']);
    expect(exec.mock.calls[0][0]).toMatch(/business\.business_packs[\s\S]*is_enabled/);
  });

  it('asks for the requested business of this tenant only', async () => {
    exec.mockResolvedValue({ rows: [row()] });
    await BusinessIndustryModel.forRequest(TENANT, BIZ);
    const [sql, params] = exec.mock.calls[0];
    expect(sql).toMatch(/b\.tenant_uuid = \$1/);
    expect(sql).toMatch(/b\.is_active = true/);
    expect(params).toEqual([TENANT, BIZ]);
  });

  it('without a requested business takes the primary active one', async () => {
    exec.mockResolvedValue({ rows: [row()] });
    await BusinessIndustryModel.forRequest(TENANT, null);
    const [sql, params] = exec.mock.calls[0];
    expect(sql).toMatch(/ORDER BY b\.is_primary DESC/);
    expect(params).toEqual([TENANT, null]);
  });

  it('reads the sub-industry of an old type through the legacy map and of a new type directly, general as the last resort', async () => {
    exec.mockResolvedValue({ rows: [row()] });
    await BusinessIndustryModel.forRequest(TENANT, null);
    const sql = exec.mock.calls[0][0];
    expect(sql).toMatch(/core\.business_types nt ON nt\.business_type_uuid = b\.business_type_uuid/);
    expect(sql).toMatch(/core\.legacy_business_type_map lm ON lm\.legacy_business_type_uuid = b\.business_type_uuid/);
    expect(sql).toMatch(/general_universal_erp/);
    expect(sql).toMatch(/core\.business_type_packs/);
  });

  it('a foreign or inactive business is a 403, like everywhere else', async () => {
    exec.mockResolvedValue({ rows: [] });
    await expect(BusinessIndustryModel.forRequest(TENANT, BIZ)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('a malformed business id is a 400 and nothing is queried', async () => {
    await expect(BusinessIndustryModel.forRequest(TENANT, 'not-a-uuid')).rejects.toMatchObject({ statusCode: 400 });
    expect(exec).not.toHaveBeenCalled();
  });

  it('a tenant without any business has no industry (plan features apply)', async () => {
    exec.mockResolvedValue({ rows: [] });
    await expect(BusinessIndustryModel.forRequest(TENANT, null)).resolves.toBeNull();
  });

  it('empty taxonomy tables (not seeded yet) give no pack ids, so the plan applies', async () => {
    exec.mockResolvedValue({ rows: [row({ sub_industry_id: null, default_packs: null, extra_packs: null })] });
    await expect(BusinessIndustryModel.forRequest(TENANT, BIZ)).resolves.toEqual({
      businessUuid: BIZ, subIndustryId: null, packIds: null,
    });
  });

  it('does not depend on the old feature_mode column', async () => {
    exec.mockResolvedValue({ rows: [row()] });
    await BusinessIndustryModel.forRequest(TENANT, BIZ);
    expect(exec.mock.calls[0][0]).not.toMatch(/feature_mode/);
  });

  it('rejects a bad tenant id', async () => {
    await expect(BusinessIndustryModel.forRequest('x', null)).rejects.toThrow(/tenant/i);
  });
});

describe('BusinessIndustryModel.packsOfType (used while a business is being created)', () => {
  const TYPE = '33333333-3333-4333-8333-333333333333';
  const db = (rows) => ({ query: jest.fn(async () => ({ rows })) });

  it('returns the sub-industry and the union of default and extra packs for an old or new type', async () => {
    const client = db([{ sub_industry_id: 'retail_supermarkets_ecommerce', default_packs: ['pos_retail_operations'], extra_packs: ['hr_payroll_attendance'] }]);
    await expect(BusinessIndustryModel.packsOfType(client, TYPE)).resolves.toEqual({
      subIndustryId: 'retail_supermarkets_ecommerce', packIds: ['pos_retail_operations', 'hr_payroll_attendance'],
    });
    const [sql, params] = client.query.mock.calls[0];
    expect(sql).toMatch(/core\.legacy_business_type_map/);
    expect(sql).toMatch(/core\.business_types/);
    expect(params).toEqual([TYPE]);
  });

  it('is null when the taxonomy holds nothing for the type', async () => {
    await expect(BusinessIndustryModel.packsOfType(db([]), TYPE)).resolves.toBeNull();
    await expect(BusinessIndustryModel.packsOfType(db([{ sub_industry_id: null, default_packs: null, extra_packs: null }]), TYPE)).resolves.toBeNull();
  });
});

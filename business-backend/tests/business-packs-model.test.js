jest.mock('../src/config/database', () => require('./helpers/noDb'));

const BusinessPacksModel = require('../src/models/BusinessPacksModel');
const { OPTIONAL_PACKS, PACK_FEATURES } = require('../src/plans/packs');

const TENANT = '11111111-1111-4111-8111-111111111111';
const BIZ = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const args = {
  tenantUuid: TENANT, businessUuid: BIZ, packId: 'promotions_loyalty', isEnabled: true, source: 'owner', userId: USER,
};

const fakeDb = (rows = []) => ({ query: jest.fn().mockResolvedValue({ rows }) });

describe('OPTIONAL_PACKS', () => {
  it('lists the modules an owner may switch on or off, and cannot be changed at run time', () => {
    expect(OPTIONAL_PACKS).toEqual([
      'online_marketplace_channel', 'promotions_loyalty', 'hr_payroll_attendance',
      'distribution_dealer', 'batch_serial_expiry', 'warranty_repair_jobs',
    ]);
    expect(Object.isFrozen(OPTIONAL_PACKS)).toBe(true);
    OPTIONAL_PACKS.forEach((id) => expect(PACK_FEATURES[id].length).toBeGreaterThan(0));
  });
});

describe('BusinessPacksModel', () => {
  it('rows() returns the packs of one business in camel case', async () => {
    const db = fakeDb([{ pack_id: 'promotions_loyalty', is_enabled: false, source: 'owner' }]);
    await expect(BusinessPacksModel.rows(db, BIZ))
      .resolves.toEqual([{ packId: 'promotions_loyalty', isEnabled: false, source: 'owner' }]);
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toMatch(/FROM business\.business_packs[\s\S]*business_uuid = \$1/);
    expect(params).toEqual([BIZ]);
  });

  it('save() writes the choice and overwrites an earlier one', async () => {
    const db = fakeDb();
    await BusinessPacksModel.save(db, args);
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO business\.business_packs/);
    expect(sql).toMatch(/ON CONFLICT \(business_uuid, pack_id\) DO UPDATE/);
    expect(params).toEqual([TENANT, BIZ, 'promotions_loyalty', true, 'owner', USER]);
  });

  it('save() records no user when none is given', async () => {
    const db = fakeDb();
    await BusinessPacksModel.save(db, { ...args, userId: undefined });
    expect(db.query.mock.calls[0][1][5]).toBeNull();
  });

  it('enableModules() sends nothing when the packs bring no module', async () => {
    const db = fakeDb();
    await BusinessPacksModel.enableModules(db, TENANT, ['promotions_loyalty']);
    await BusinessPacksModel.enableModules(db, TENANT, []);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('enableModules() switches on the tenant modules of the packs', async () => {
    const db = fakeDb();
    await BusinessPacksModel.enableModules(db, TENANT, ['hr_payroll_attendance']);
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO core\.tenant_modules/);
    expect(sql).toMatch(/ON CONFLICT \(tenant_uuid, module_uuid\) DO UPDATE SET is_enabled = true/);
    expect(params).toEqual([TENANT, ['HRM', 'PRL']]);
  });
});

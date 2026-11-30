jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const pool = require('../src/config/database');
const PlanModel = require('../src/models/PlanModel');
const MemberModel = require('../src/models/MemberModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessPacksModel = require('../src/models/BusinessPacksModel');
const BusinessScope = require('../src/utils/businessScope');
const { OPTIONAL_PACKS, PACK_FEATURES } = require('../src/plans/packs');
const { fakeClient } = require('./helpers/fakeClient');
const { FULL_PLAN } = require('./helpers/plans');
const { bearer, TENANT_A, USER_A, USER_B } = require('./helpers/auth');

const BIZ = 'b1111111-1111-4111-8111-111111111111';
const RETAIL = ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'promotions_loyalty', 'online_marketplace_channel'];

let app;
let client;
let business;
let ownRows;
let save;
let enableModules;

const owner = () => bearer(USER_A, 'grameen_business_tenant');
const staff = () => bearer(USER_B, 'grameen_business_staff');
const list = (who = owner()) => request(app).get('/api/v1/business-features').set(who);
const put = (packId, body, who = owner()) => request(app).put(`/api/v1/business-features/${packId}`).set(who).send(body);
const packOf = (res, id) => res.body.data.packs.find((p) => p.id === id);

beforeEach(() => {
  app = createApp();
  business = { default_packs: RETAIL, extra_packs: null };
  ownRows = [];
  client = fakeClient();
  pool.query.mockImplementation(async (sql) => {
    if (/FROM business\.businesses b/.test(sql)) return { rows: business ? [business] : [] };
    if (/FROM business\.business_packs/.test(sql)) return { rows: ownRows };
    throw new Error(`Unexpected query: ${sql}`);
  });
  pool.connect.mockImplementation(async () => client);
  jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockImplementation(async (id) => (id === USER_A ? TENANT_A : null));
  jest.spyOn(MemberModel, 'findActiveByUser').mockImplementation(async (id) => (
    id === USER_B ? { tenant_uuid: TENANT_A, role: 'manager', business_uuid: null } : null
  ));
  jest.spyOn(BusinessScope, 'resolveBusiness').mockImplementation(async (tenant, requested) => {
    if (requested && requested !== BIZ) throw Object.assign(new Error('forbidden'), { statusCode: 403 });
    return BIZ;
  });
  save = jest.spyOn(BusinessPacksModel, 'save').mockResolvedValue();
  enableModules = jest.spyOn(BusinessPacksModel, 'enableModules').mockResolvedValue();
});
afterEach(() => { jest.restoreAllMocks(); pool.query.mockReset(); pool.connect.mockReset(); });

describe('GET /api/v1/business-features', () => {
  it('needs a sign-in', async () => {
    expect((await request(app).get('/api/v1/business-features')).status).toBe(401);
  });

  it('lists the optional packs, with what the type includes already on and fixed', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data)).toEqual(['packs']);
    expect(res.body.data.packs.map((p) => p.id)).toEqual([...OPTIONAL_PACKS]);
    expect(packOf(res, 'online_marketplace_channel')).toEqual({
      id: 'online_marketplace_channel', features: [...PACK_FEATURES.online_marketplace_channel],
      enabled: true, included: true, canChange: false, inPlan: true,
    });
    expect(packOf(res, 'hr_payroll_attendance')).toMatchObject({ enabled: false, included: false, canChange: true });
  });

  it('shows the choice already made for the business', async () => {
    ownRows = [
      { pack_id: 'hr_payroll_attendance', is_enabled: true, source: 'owner' },
      { pack_id: 'distribution_dealer', is_enabled: false, source: 'owner' },
    ];
    const res = await list();
    expect(packOf(res, 'hr_payroll_attendance').enabled).toBe(true);
    expect(packOf(res, 'distribution_dealer').enabled).toBe(false);
  });

  it('says which packs the plan does not cover', async () => {
    PlanModel.getForTenant.mockResolvedValue({
      code: 'dokandar', subscription_amount: '0', features: ['marketplace', 'promotions'], limits: {},
    });
    const res = await list();
    expect(packOf(res, 'promotions_loyalty').inPlan).toBe(true);
    expect(packOf(res, 'hr_payroll_attendance').inPlan).toBe(false);
  });

  it('does not depend on the old feature_mode column', async () => {
    await list();
    const sql = pool.query.mock.calls.map((c) => c[0]).join(' ');
    expect(sql).not.toMatch(/feature_mode/);
  });

  it('staff may read', async () => {
    expect((await list(staff())).status).toBe(200);
  });

  it('a business that is not the tenant\'s is refused', async () => {
    const res = await list().set('X-Business-Id', 'c1111111-1111-4111-8111-111111111111');
    expect(res.status).toBe(403);
  });
});

describe('PUT /api/v1/business-features/:packId', () => {
  it('switches a pack on, as the owner, and enables its modules', async () => {
    const res = await put('hr_payroll_attendance', { enabled: true });
    expect(res.status).toBe(200);
    expect(res.body.data.packs).toHaveLength(OPTIONAL_PACKS.length);
    expect(save).toHaveBeenCalledWith(client, {
      tenantUuid: TENANT_A, businessUuid: BIZ, packId: 'hr_payroll_attendance',
      isEnabled: true, source: 'owner', userId: USER_A,
    });
    expect(enableModules).toHaveBeenCalledWith(client, TENANT_A, ['hr_payroll_attendance']);
    expect(client.sqls()).toEqual(['BEGIN', 'COMMIT']);
    expect(client.release).toHaveBeenCalled();
  });

  it('switches a pack off without touching modules', async () => {
    const res = await put('hr_payroll_attendance', { enabled: false });
    expect(res.status).toBe(200);
    expect(save.mock.calls[0][1]).toMatchObject({ isEnabled: false, source: 'owner' });
    expect(enableModules).not.toHaveBeenCalled();
  });

  it('keeps nothing when the modules cannot be enabled', async () => {
    enableModules.mockRejectedValue(new Error('boom'));
    const res = await put('hr_payroll_attendance', { enabled: true });
    expect(res.status).toBe(500);
    expect(client.sqls()).toEqual(['BEGIN', 'ROLLBACK']);
    expect(client.release).toHaveBeenCalled();
  });

  it('is closed to staff', async () => {
    const res = await put('hr_payroll_attendance', { enabled: true }, staff());
    expect(res.status).toBe(403);
    expect(save).not.toHaveBeenCalled();
  });

  it.each([[{ enabled: 'true' }], [{ enabled: 1 }], [{}]])('refuses %j', async (body) => {
    const res = await put('hr_payroll_attendance', body);
    expect(res.status).toBe(400);
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a pack that is not optional', async () => {
    expect((await put('restaurant_kitchen', { enabled: true })).status).toBe(400);
    expect((await put('nope', { enabled: true })).status).toBe(400);
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a pack the business type includes', async () => {
    const res = await put('promotions_loyalty', { enabled: false });
    expect(res.status).toBe(400);
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a business that is not the tenant\'s', async () => {
    const res = await put('hr_payroll_attendance', { enabled: true }).set('X-Business-Id', 'c1111111-1111-4111-8111-111111111111');
    expect(res.status).toBe(403);
    expect(save).not.toHaveBeenCalled();
  });
});

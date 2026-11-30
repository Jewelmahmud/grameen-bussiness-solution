/** Phase 2: the owner's staff screen API (/api/v1/staff). GiLab and the DB are mocked. */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const MemberModel = require('../src/models/MemberModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const Gilab = require('../src/auth/gilabAppClient');
const { bearer, TENANT_A, USER_A, USER_B } = require('./helpers/auth');

const PERSON = '33333333-3333-4333-8333-333333333333';
const MEMBER = '44444444-4444-4444-8444-444444444444';
const OWNER = bearer(USER_A, 'grameen_business_tenant');
const STAFF = bearer(USER_B, 'saas_user');
let app;

beforeEach(() => {
  jest.restoreAllMocks();
  app = createApp();
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  jest.spyOn(MemberModel, 'countActive').mockResolvedValue(0);
  jest.spyOn(MemberModel, 'add').mockImplementation(async (t, d) => ({ member_uuid: MEMBER, tenant_uuid: t, user_uuid: d.user_uuid, role: d.role, status: 'active' }));
});

describe('who may use it', () => {
  it('needs a login', async () => {
    expect((await request(app).get('/api/v1/staff')).status).toBe(401);
  });

  it('is closed to staff of every role', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({ member_uuid: MEMBER, tenant_uuid: TENANT_A, role: 'manager', business_uuid: null });
    for (const [m, p] of [['get', '/api/v1/staff'], ['post', '/api/v1/staff'], ['post', '/api/v1/staff/lookup'], ['patch', `/api/v1/staff/${MEMBER}`], ['delete', `/api/v1/staff/${MEMBER}`]]) {
      const res = await request(app)[m](p).set(STAFF).send({});
      expect(res.status).toBe(403);
    }
  });
});

describe('list', () => {
  it('returns the tenant\'s staff', async () => {
    jest.spyOn(MemberModel, 'list').mockResolvedValue([{ member_uuid: MEMBER, role: 'cashier', name: 'রহিম' }]);
    const res = await request(app).get('/api/v1/staff').set(OWNER);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(MemberModel.list).toHaveBeenCalledWith(TENANT_A);
  });
});

describe('lookup', () => {
  it('tells whether the phone already has a GiLab account, with the name', async () => {
    jest.spyOn(Gilab, 'lookup').mockResolvedValue({ id: PERSON, firstName: 'রহিম', lastName: 'মিয়া', phone: '01711111111', email: null });
    const res = await request(app).post('/api/v1/staff/lookup').set(OWNER).send({ phone: '01711111111' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ found: true, name: 'রহিম মিয়া', phone: '01711111111' });
  });

  it('found:false when there is none; a missing phone is a 400', async () => {
    jest.spyOn(Gilab, 'lookup').mockResolvedValue(null);
    expect((await request(app).post('/api/v1/staff/lookup').set(OWNER).send({ phone: '01711111111' })).body.data).toEqual({ found: false });
    expect((await request(app).post('/api/v1/staff/lookup').set(OWNER).send({})).status).toBe(400);
  });
});

describe('add', () => {
  it('an existing GiLab account gets the saas_user role and becomes a member', async () => {
    jest.spyOn(Gilab, 'lookup').mockResolvedValue({ id: PERSON, firstName: 'রহিম', lastName: 'মিয়া', phone: '01711111111', email: null });
    const grant = jest.spyOn(Gilab, 'grantRole').mockResolvedValue();
    const reg = jest.spyOn(Gilab, 'register');
    const res = await request(app).post('/api/v1/staff').set(OWNER).send({ phone: '01711111111', role: 'cashier', designation: 'ক্যাশিয়ার' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ member_uuid: MEMBER, role: 'cashier', account: 'existing' });
    expect(grant).toHaveBeenCalledWith(PERSON, expect.any(String));
    expect(reg).not.toHaveBeenCalled();
    expect(MemberModel.add).toHaveBeenCalledWith(TENANT_A, expect.objectContaining({ user_uuid: PERSON, role: 'cashier', first_name: 'রহিম' }), USER_A);
  });

  it('an unknown phone is registered as a new saas_user when the owner gave the details', async () => {
    jest.spyOn(Gilab, 'lookup').mockResolvedValue(null);
    const reg = jest.spyOn(Gilab, 'register').mockResolvedValue(PERSON);
    const res = await request(app).post('/api/v1/staff').set(OWNER)
      .send({ phone: '01711111111', role: 'staff', first_name: 'করিম', last_name: 'মিয়া', password: 'Passw0rd!', email: 'k@example.com' });
    expect(res.status).toBe(201);
    expect(res.body.data.account).toBe('created');
    expect(reg).toHaveBeenCalledWith(expect.objectContaining({ phone: '01711111111', firstName: 'করিম', password: 'Passw0rd!' }));
    expect(MemberModel.add).toHaveBeenCalledWith(TENANT_A, expect.objectContaining({ user_uuid: PERSON }), USER_A);
  });

  it('an unknown phone without name and password is a 400 naming what is missing; nothing is created', async () => {
    jest.spyOn(Gilab, 'lookup').mockResolvedValue(null);
    const reg = jest.spyOn(Gilab, 'register');
    const res = await request(app).post('/api/v1/staff').set(OWNER).send({ phone: '01711111111', role: 'staff' });
    expect(res.status).toBe(400);
    expect(res.body.needs).toEqual(expect.arrayContaining(['first_name', 'password']));
    expect(reg).not.toHaveBeenCalled();
    expect(MemberModel.add).not.toHaveBeenCalled();
  });

  it('rejects an unknown role before calling GiLab', async () => {
    const look = jest.spyOn(Gilab, 'lookup');
    const res = await request(app).post('/api/v1/staff').set(OWNER).send({ phone: '01711111111', role: 'owner' });
    expect(res.status).toBe(400);
    expect(look).not.toHaveBeenCalled();
  });

  it('stops when the plan\'s users limit (owner + active staff) is reached', async () => {
    PlanModel.getForTenant.mockResolvedValue({ code: 'dokandar', subscription_amount: 499, features: '[]', limits: JSON.stringify({ users: 3 }) });
    MemberModel.countActive.mockResolvedValue(2); // owner + 2 = 3 of 3
    const look = jest.spyOn(Gilab, 'lookup');
    const res = await request(app).post('/api/v1/staff').set(OWNER).send({ phone: '01711111111', role: 'staff' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PLAN_LIMIT_REACHED');
    expect(look).not.toHaveBeenCalled();
  });

  it('passes the model\'s refusals through (already a member = 409)', async () => {
    jest.spyOn(Gilab, 'lookup').mockResolvedValue({ id: PERSON, firstName: 'রহিম', lastName: null, phone: '01711111111', email: null });
    jest.spyOn(Gilab, 'grantRole').mockResolvedValue();
    MemberModel.add.mockRejectedValue(Object.assign(new Error('এই ব্যক্তি আগেই স্টাফ হিসেবে যুক্ত আছে'), { statusCode: 409 }));
    const res = await request(app).post('/api/v1/staff').set(OWNER).send({ phone: '01711111111', role: 'staff' });
    expect(res.status).toBe(409);
  });
});

describe('update and remove', () => {
  it('patches role / scope / status as the owner', async () => {
    jest.spyOn(MemberModel, 'update').mockResolvedValue({ member_uuid: MEMBER, role: 'manager', status: 'active' });
    const res = await request(app).patch(`/api/v1/staff/${MEMBER}`).set(OWNER).send({ role: 'manager' });
    expect(res.status).toBe(200);
    expect(MemberModel.update).toHaveBeenCalledWith(TENANT_A, MEMBER, expect.objectContaining({ role: 'manager' }), USER_A);
  });

  it('removes (ends the membership)', async () => {
    jest.spyOn(MemberModel, 'remove').mockResolvedValue({ member_uuid: MEMBER, status: 'removed' });
    const res = await request(app).delete(`/api/v1/staff/${MEMBER}`).set(OWNER);
    expect(res.status).toBe(200);
    expect(MemberModel.remove).toHaveBeenCalledWith(TENANT_A, MEMBER, USER_A);
  });

  it('a malformed id is a 400', async () => {
    expect((await request(app).patch('/api/v1/staff/not-a-uuid').set(OWNER).send({ role: 'staff' })).status).toBe(400);
  });
});

describe('/me/entitlements for staff', () => {
  it('carries the member\'s role and permissions', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({ member_uuid: MEMBER, tenant_uuid: TENANT_A, role: 'cashier', business_uuid: null });
    jest.spyOn(PlanModel, 'countTenantProducts').mockResolvedValue(0);
    jest.spyOn(PlanModel, 'getRequestedPlanCode').mockResolvedValue(null);
    const res = await request(app).get('/api/v1/me/entitlements').set(STAFF);
    expect(res.status).toBe(200);
    expect(res.body.data.member).toMatchObject({ role: 'cashier' });
    expect(res.body.data.member.permissions.sales).toEqual(['read', 'write']);
  });

  it('an owner gets member:null', async () => {
    jest.spyOn(PlanModel, 'countTenantProducts').mockResolvedValue(0);
    jest.spyOn(PlanModel, 'getRequestedPlanCode').mockResolvedValue(null);
    const res = await request(app).get('/api/v1/me/entitlements').set(OWNER);
    expect(res.body.data.member).toBeNull();
  });
});

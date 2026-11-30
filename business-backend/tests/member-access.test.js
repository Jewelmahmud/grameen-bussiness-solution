/** Phase 2: staff reach the owner's tenant through a membership and are limited by role. */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const MemberModel = require('../src/models/MemberModel');
const PlanModel = require('../src/models/PlanModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const TenantContext = require('../src/utils/tenantContext');
const { requirePermission } = require('../src/middleware/permissions');
const { bearer, TENANT_A, USER_A, USER_B } = require('./helpers/auth');

const BIZ_1 = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1';
const BIZ_2 = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const STAFF = USER_B;
const member = (role, business_uuid = null) => ({ member_uuid: 'm', tenant_uuid: TENANT_A, user_uuid: STAFF, role, business_uuid, status: 'active' });
const asStaff = { id: STAFF, roles: ['saas_user'] };

beforeEach(() => {
  jest.restoreAllMocks();
  pool.query.mockReset();
  pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(null);
});

describe('TenantContext.resolve for staff', () => {
  it('a saas_user with an active membership works in the member\'s tenant, writes included', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('cashier'));
    const req = { user: asStaff, body: {}, query: {}, headers: {} };
    expect(await TenantContext.resolve(req)).toEqual({ tenantUuid: TENANT_A });
    expect(req.member.role).toBe('cashier');
  });

  it('a saas_user without a membership is still refused', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(null);
    await expect(TenantContext.resolve({ user: asStaff, body: {}, query: {}, headers: {} })).rejects.toMatchObject({ statusCode: 403 });
  });

  it('a staff member cannot choose another tenant with tenant_uuid', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('manager'));
    const req = { user: asStaff, body: {}, query: { tenant_uuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }, headers: {} };
    expect((await TenantContext.resolve(req)).tenantUuid).toBe(TENANT_A);
  });

  it('an owner never touches the membership table', async () => {
    const spy = jest.spyOn(MemberModel, 'findActiveByUser');
    TenantSettingsModel.getTenantUuidForUser.mockResolvedValue(TENANT_A);
    const req = { user: { id: USER_A, roles: ['grameen_business_tenant'] }, body: {}, query: {}, headers: {} };
    expect((await TenantContext.resolve(req)).tenantUuid).toBe(TENANT_A);
    expect(spy).not.toHaveBeenCalled();
    expect(req.member).toBeUndefined();
  });
});

describe('TenantContext.resolveScope for staff', () => {
  const req = (extra = {}) => ({ user: asStaff, body: {}, query: {}, headers: {}, ...extra });

  it('a member tied to one business defaults to it and may not ask for another', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('cashier', BIZ_1));
    const resolve = jest.spyOn(BusinessScope, 'resolveBusiness').mockImplementation(async (t, requested) => requested || 'primary');
    expect((await TenantContext.resolveScope(req())).businessUuid).toBe(BIZ_1);
    expect(resolve).toHaveBeenCalledWith(TENANT_A, BIZ_1);
    await expect(TenantContext.resolveScope(req({ headers: { 'x-business-id': BIZ_2 } }))).rejects.toMatchObject({ statusCode: 403 });
    expect((await TenantContext.resolveScope(req({ headers: { 'x-business-id': BIZ_1 } }))).businessUuid).toBe(BIZ_1);
  });

  it('a member of all businesses behaves like the owner', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('manager', null));
    jest.spyOn(BusinessScope, 'resolveBusiness').mockImplementation(async (t, requested) => requested || 'primary');
    expect((await TenantContext.resolveScope(req({ headers: { 'x-business-id': BIZ_2 } }))).businessUuid).toBe(BIZ_2);
    expect((await TenantContext.resolveScope(req())).businessUuid).toBe('primary');
  });
});

describe('requirePermission', () => {
  const run = async (user, module, reqExtra = {}) => {
    const req = { user, method: 'GET', path: '/x', body: {}, query: {}, headers: {}, ...reqExtra };
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    const next = jest.fn();
    await requirePermission(module)(req, res, next);
    return { res, next };
  };

  it('lets owners, vendors and platform admins through without a lookup', async () => {
    const spy = jest.spyOn(MemberModel, 'findActiveByUser');
    for (const role of ['grameen_business_tenant', 'grameen_bazaar_vendor', 'super_admin', 'admin']) {
      const { next } = await run({ id: USER_A, roles: [role] }, 'finance');
      expect(next).toHaveBeenCalled();
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('lets a member through when the role allows the action, else 403 PERMISSION_DENIED', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('cashier'));
    expect((await run(asStaff, 'sales', { method: 'POST', path: '/pos' })).next).toHaveBeenCalled();
    const denied = await run(asStaff, 'inventory', { method: 'POST', path: '/adjustments' });
    expect(denied.next).not.toHaveBeenCalled();
    expect(denied.res.statusCode).toBe(403);
    expect(denied.res.body).toMatchObject({ code: 'PERMISSION_DENIED', module: 'inventory', action: 'write' });
  });

  it('finance mount checks halkhata separately from the books', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('cashier'));
    expect((await run(asStaff, 'finance', { method: 'POST', path: '/halkhata/payment' })).next).toHaveBeenCalled();
    expect((await run(asStaff, 'finance', { method: 'GET', path: '/cash-book' })).res.statusCode).toBe(403);
  });

  it('receiving goods is allowed to staff but creating a PO is not', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('staff'));
    expect((await run(asStaff, 'purchasing', { method: 'POST', path: '/purchase-orders/1/receive' })).next).toHaveBeenCalled();
    expect((await run(asStaff, 'purchasing', { method: 'POST', path: '/purchase-orders' })).res.statusCode).toBe(403);
  });

  it('someone with no membership and no owner role is left to the existing checks', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(null);
    expect((await run(asStaff, 'sales')).next).toHaveBeenCalled();
    expect((await run({ id: USER_A, roles: ['support_agent'] }, 'sales')).next).toHaveBeenCalled();
  });
});

describe('wired into the routes', () => {
  const app = createApp();
  beforeEach(() => {
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
  });

  it('a cashier is refused the cash book and stock adjustments, an accountant the POS', async () => {
    const asCashier = jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('cashier'));
    const cash = await request(app).get('/api/v1/finance/cash-book').set(bearer(STAFF, 'saas_user'));
    expect(cash.status).toBe(403);
    expect(cash.body.code).toBe('PERMISSION_DENIED');
    const adj = await request(app).post('/api/v1/inventory/adjustments').set(bearer(STAFF, 'saas_user')).send({});
    expect(adj.status).toBe(403);
    expect(adj.body.code).toBe('PERMISSION_DENIED');
    asCashier.mockResolvedValue(member('accountant'));
    const pos = await request(app).post('/api/v1/sales/pos').set(bearer(STAFF, 'saas_user')).send({});
    expect(pos.status).toBe(403);
    expect(pos.body.code).toBe('PERMISSION_DENIED');
  });

  it('staff cannot reach the owner-only areas', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('manager'));
    const summary = await request(app).get('/api/v1/business/summary').set(bearer(STAFF, 'saas_user'));
    expect(summary.status).toBe(403);
    const settings = await request(app).post('/api/v1/tenant/settings').set(bearer(STAFF, 'saas_user')).send({});
    expect(settings.status).toBe(403);
  });

  it('a manager passes the gate (the request reaches the controller)', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(member('manager'));
    const res = await request(app).get('/api/v1/finance/cash-book').set(bearer(STAFF, 'saas_user'));
    expect(res.body.code).not.toBe('PERMISSION_DENIED');
  });
});

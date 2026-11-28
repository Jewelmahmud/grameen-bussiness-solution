/**
 * Phase 1 (industry-platform-plan.md): every request works on ONE business of the tenant.
 * The business comes from the X-Business-Id header (or business_uuid from old clients), must belong to
 * the tenant and be active, and falls back to the primary business when nothing is sent.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const pool = require('../src/config/database');
const BusinessScope = require('../src/utils/businessScope');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const { TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A1 = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const BIZ_A2 = 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2';

/** The database: tenant A owns two active businesses; A1 is primary. */
function fakeBusinesses({ active = [BIZ_A1, BIZ_A2], primary = BIZ_A1 } = {}) {
  pool.query.mockImplementation(async (sql, params = []) => {
    if (/business_uuid = \$2/.test(sql)) {
      const [tenant, biz] = params;
      return { rows: tenant === TENANT_A && active.includes(biz) ? [{ business_uuid: biz }] : [] };
    }
    if (/ORDER BY is_primary DESC/.test(sql)) {
      return { rows: params[0] === TENANT_A && primary ? [{ business_uuid: primary }] : [] };
    }
    throw new Error(`unexpected SQL ${sql}`);
  });
}

const sqlCalls = () => pool.query.mock.calls.map(([sql]) => sql);

beforeEach(() => pool.query.mockReset());
afterEach(() => jest.restoreAllMocks());

describe('BusinessScope.resolveBusiness', () => {
  it("returns the requested business when it is the tenant's and active", async () => {
    fakeBusinesses();
    await expect(BusinessScope.resolveBusiness(TENANT_A, BIZ_A2)).resolves.toBe(BIZ_A2);
    expect(sqlCalls()[0]).toMatch(/tenant_uuid = \$1 AND business_uuid = \$2 AND is_active = true/);
  });

  it("refuses another tenant's business with 403", async () => {
    fakeBusinesses({ active: [BIZ_A1] });
    await expect(BusinessScope.resolveBusiness(TENANT_A, BIZ_A2)).rejects.toMatchObject({
      statusCode: 403, message: 'এই ব্যবসায় আপনার প্রবেশাধিকার নেই',
    });
  });

  it('refuses an inactive business with 403 (the query only finds active ones)', async () => {
    fakeBusinesses({ active: [BIZ_A1] }); // A2 exists but is_active=false → not returned
    await expect(BusinessScope.resolveBusiness(TENANT_A, BIZ_A2)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('refuses a malformed id with 400 before touching the database', async () => {
    fakeBusinesses();
    await expect(BusinessScope.resolveBusiness(TENANT_A, 'abc')).rejects.toMatchObject({
      statusCode: 400, message: 'অবৈধ ব্যবসা আইডি',
    });
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('falls back to the primary active business when nothing is requested', async () => {
    fakeBusinesses({ primary: BIZ_A1 });
    await expect(BusinessScope.resolveBusiness(TENANT_A, null)).resolves.toBe(BIZ_A1);
    expect(sqlCalls()[0]).toMatch(/is_active = true/);
    expect(sqlCalls()[0]).toMatch(/ORDER BY is_primary DESC, created_at ASC/);
  });

  it('answers 400 when the tenant has no active business', async () => {
    fakeBusinesses({ active: [], primary: null });
    await expect(BusinessScope.resolveBusiness(TENANT_A, undefined)).rejects.toMatchObject({
      statusCode: 400, message: 'কোনো সক্রিয় ব্যবসা পাওয়া যায়নি',
    });
  });
});

describe('BusinessScope.requestedBusiness', () => {
  it('reads the X-Business-Id header first', () => {
    const req = { headers: { 'x-business-id': BIZ_A2 }, body: { business_uuid: BIZ_A1 }, query: {} };
    expect(BusinessScope.requestedBusiness(req)).toBe(BIZ_A2);
  });

  it('falls back to body or query business_uuid for old clients', () => {
    expect(BusinessScope.requestedBusiness({ headers: {}, body: { business_uuid: BIZ_A1 }, query: {} })).toBe(BIZ_A1);
    expect(BusinessScope.requestedBusiness({ headers: {}, body: {}, query: { business_uuid: BIZ_A2 } })).toBe(BIZ_A2);
    expect(BusinessScope.requestedBusiness({ headers: {}, query: {} })).toBeNull();
  });
});

describe('BusinessScope.assertScope', () => {
  it('throws when the business is missing, so a model never runs across all businesses', () => {
    expect(() => BusinessScope.assertScope({ tenantUuid: TENANT_A })).toThrow('scope required');
    expect(() => BusinessScope.assertScope(TENANT_A)).toThrow('scope required');
    expect(() => BusinessScope.assertScope({ tenantUuid: TENANT_A, businessUuid: BIZ_A1 })).not.toThrow();
  });
});

describe('TenantContext.resolveScope', () => {
  const owner = { id: USER_A, roles: [{ name: 'grameen_business_tenant' }] };

  it('returns the tenant and the business named in the header', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    fakeBusinesses();
    const req = { user: owner, headers: { 'x-business-id': BIZ_A2 }, body: {}, query: {} };
    await expect(TenantContext.resolveScope(req)).resolves.toEqual({ tenantUuid: TENANT_A, businessUuid: BIZ_A2 });
  });

  it('uses the primary business when no header is sent (old clients keep working)', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    fakeBusinesses();
    const req = { user: owner, headers: {}, body: {}, query: {} };
    await expect(TenantContext.resolveScope(req)).resolves.toEqual({ tenantUuid: TENANT_A, businessUuid: BIZ_A1 });
  });

  it('keeps the 401 / 403 of resolve', async () => {
    await expect(TenantContext.resolveScope({ headers: {}, body: {}, query: {} })).rejects.toMatchObject({ statusCode: 401 });
    const shopper = { id: USER_A, roles: [{ name: 'customer' }] };
    const member = jest.spyOn(require('../src/models/MemberModel'), 'findActiveByUser').mockResolvedValue(null); // not staff either
    await expect(TenantContext.resolveScope({ user: shopper, headers: {}, body: {}, query: {} }))
      .rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('CORS', () => {
  it('lets the browser send X-Business-Id', async () => {
    const createApp = require('../src/app');
    const res = await request(createApp())
      .options('/api/v1/finance/accounts')
      .set('Origin', 'http://localhost:3004')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization,x-business-id');
    expect(res.headers['access-control-allow-headers']).toMatch(/x-business-id/i);
  });
});

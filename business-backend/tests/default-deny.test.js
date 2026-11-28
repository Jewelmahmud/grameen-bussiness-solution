jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const PUBLIC_ROUTES = require('../src/routes/publicRoutes');
const MarketplaceProductModel = require('../src/models/MarketplaceProductModel');
const { listRoutes, concretePath } = require('./helpers/routeList');
const { bearer, USER_A, ADMIN_ID } = require('./helpers/auth');

jest.setTimeout(120000);

const app = createApp();
const ROUTES = listRoutes(app).filter((r) => r.path.startsWith('/api/v1'));
const isPublic = (r) => PUBLIC_ROUTES.some((p) => p.method === r.method && p.path === r.path);

describe('default deny: every API route needs a login unless it is on the public list', () => {
  it('finds the API routes', () => {
    expect(ROUTES.length).toBeGreaterThan(200);
  });

  it('every entry on the public list is a real route (no stale entries)', () => {
    const real = new Set(ROUTES.map((r) => `${r.method} ${r.path}`));
    PUBLIC_ROUTES.forEach((p) => expect(real).toContain(`${p.method} ${p.path}`));
  });

  it('routes not on the public list answer 401 to anonymous callers', async () => {
    const leaks = [];
    for (const r of ROUTES.filter((x) => !isPublic(x))) {
      // eslint-disable-next-line no-await-in-loop
      const res = await request(app)[r.method.toLowerCase()](concretePath(r.path)).send({});
      if (res.status !== 401) leaks.push(`${r.method} ${r.path} -> ${res.status}`);
    }
    expect(leaks).toEqual([]);
  });

  it('routes on the public list do not demand a login', async () => {
    const blocked = [];
    for (const r of ROUTES.filter(isPublic)) {
      // eslint-disable-next-line no-await-in-loop
      const res = await request(app)[r.method.toLowerCase()](concretePath(r.path)).send({});
      if (res.status === 401) blocked.push(`${r.method} ${r.path}`);
    }
    expect(blocked).toEqual([]);
  });

  it.each([
    ['GET', '/api/v1/db/info'],
    ['GET', '/api/v1/auth/config'],
  ])('%s %s is for platform admins only', async (method, path) => {
    expect(isPublic({ method, path })).toBe(false);
    const asTenant = await request(app)[method.toLowerCase()](path).set(bearer(USER_A, 'grameen_business_tenant'));
    expect(asTenant.status).toBe(403);
    const asAdmin = await request(app)[method.toLowerCase()](path).set(bearer(ADMIN_ID, 'admin'));
    expect([401, 403]).not.toContain(asAdmin.status);
  });
});

describe('public seller product list', () => {
  afterEach(() => jest.restoreAllMocks());

  it('only ever lists live (approved, enabled) products, whatever status is asked for', async () => {
    const model = jest.spyOn(MarketplaceProductModel, 'getProductsByBusiness').mockResolvedValue([]);
    const res = await request(app)
      .get('/api/v1/marketplace/businesses/7c9e6679-7425-40de-944b-e07fc1f90ae7/products?marketplace_status=draft');
    expect(res.status).toBe(200);
    expect(model).toHaveBeenCalledWith('7c9e6679-7425-40de-944b-e07fc1f90ae7', expect.objectContaining({ liveOnly: true }));
    expect(model.mock.calls[0][1].marketplace_status).toBeUndefined();
  });

  it('the model restricts liveOnly queries to approved, enabled, active products of enabled sellers', async () => {
    const SafeQuery = require('../src/utils/safeQuery');
    const exec = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    await MarketplaceProductModel.getProductsByBusiness('7c9e6679-7425-40de-944b-e07fc1f90ae7', { liveOnly: true, marketplace_status: 'draft' });
    const [sql, params] = exec.mock.calls[0];
    expect(sql).toMatch(/p\.marketplace_status = 'approved'/);
    expect(sql).toMatch(/p\.is_marketplace_enabled = true/);
    expect(sql).toMatch(/b\.is_marketplace_enabled = true/);
    expect(sql).toMatch(/p\.is_active = true/);
    expect(params).not.toContain('draft');
  });
});

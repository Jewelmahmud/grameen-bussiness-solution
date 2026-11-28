jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { bearer, USER_A } = require('./helpers/auth');

const ROUTES = ['/api/v1/tenant', '/api/v1/tenant/modules', '/api/v1/tenant/settings'];

describe('tenant routes use the shared GiLab role rules', () => {
  it.each(ROUTES)('a paying owner (grameen_business_tenant) is allowed on GET %s', async (url) => {
    const res = await request(createApp()).get(url).set(bearer(USER_A, 'grameen_business_tenant'));
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  // GET /tenant/settings is public by design (read with a tenantUuid), so it is not listed here.
  it.each(ROUTES.slice(0, 2))('a shopper (customer) is refused on GET %s', async (url) => {
    const res = await request(createApp()).get(url).set(bearer(USER_A, 'customer'));
    expect(res.status).toBe(403);
  });

  it.each(ROUTES)('an anonymous caller is refused on GET %s', async (url) => {
    const res = await request(createApp()).get(url);
    expect(res.status).toBe(401);
  });
});

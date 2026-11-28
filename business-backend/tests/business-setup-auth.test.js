jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const AuthMiddleware = require('../src/middleware/authMiddleware');
const { bearer, USER_A } = require('./helpers/auth');

beforeEach(() => AuthMiddleware.clearCaches());
afterEach(() => jest.restoreAllMocks());

/**
 * The old business setup API (written for the retired BusinessSetupForm) was removed on 2026-11-20:
 * it looked tenants up by GiLab company (shared by all vendors) and wrote tenant columns that no
 * longer exist. Setup now goes through POST /api/v1/onboarding/business.
 */
describe('old business setup API', () => {
  it.each([
    ['post', '/api/v1/business/setup'],
    ['put', '/api/v1/business/setup'],
    ['get', '/api/v1/business/setup'],
    ['get', '/api/v1/business/setup/status'],
  ])('%s %s is gone', async (method, url) => {
    const res = await request(createApp())[method](url).set(bearer(USER_A, 'grameen_bazaar_vendor')).send({});
    expect(res.status).toBe(404);
  });

  it('still needs a login (nothing under /business/setup became public)', async () => {
    const res = await request(createApp()).get('/api/v1/business/setup');
    expect(res.status).toBe(401);
  });

  it('business type lists stay public', async () => {
    const res = await request(createApp()).get('/api/v1/business/catalog');
    expect(res.status).not.toBe(401);
  });
});

jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const authService = require('../src/services/authService');
const { bearer, USER_A, ADMIN_ID } = require('./helpers/auth');

let listUsers;
beforeEach(() => {
  listUsers = jest.spyOn(authService, 'getUsersForGrameenBazaar').mockResolvedValue({ success: true, data: [] });
});
afterEach(() => jest.restoreAllMocks());

describe.each(['/api/v1/users', '/api/v1/auth/users'])('GET %s (GiLab user list)', (url) => {
  it('is refused without a token and never asks GiLab', async () => {
    const res = await request(createApp()).get(url);
    expect(res.status).toBe(401);
    expect(listUsers).not.toHaveBeenCalled();
  });

  it.each(['customer', 'grameen_bazaar_vendor', 'grameen_business_tenant', 'grameen_bazaar_support'])(
    'is refused for %s',
    async (role) => {
      const res = await request(createApp()).get(url).set(bearer(USER_A, role));
      expect(res.status).toBe(403);
      expect(listUsers).not.toHaveBeenCalled();
    },
  );

  it.each(['admin', 'super_admin', 'grameen_bazaar_admin'])('is allowed for %s', async (role) => {
    const res = await request(createApp()).get(url).set(bearer(ADMIN_ID, role));
    expect(res.status).toBe(200);
    expect(listUsers).toHaveBeenCalled();
  });
});

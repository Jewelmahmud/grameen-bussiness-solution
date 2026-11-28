/**
 * ERP sign-up must create a Grameen Bazaar vendor on GiLab (POST /api/v1/registration with
 * roleName + companyId). /oauth/register only ever makes a `customer`, who can't set up a business.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const axios = require('axios');
const authService = require('../src/services/authService');
const UserModel = require('../src/models/UserModel');

const COMPANY = '11111111-2222-4333-8444-0000000000cc';
const OLD = process.env.GRAMEEN_BAZAAR_ID;

beforeEach(() => {
  process.env.GRAMEEN_BAZAAR_ID = COMPANY;
  jest.spyOn(UserModel, 'upsertUserCache').mockResolvedValue({});
});
afterEach(() => { jest.restoreAllMocks(); process.env.GRAMEEN_BAZAAR_ID = OLD; });

const signup = (extra = {}) => authService.register({
  firstName: 'Test', lastName: 'Vendor', email: 'v@example.com', phone: '+8801712345678', password: 'Aa#12345678', ...extra,
});

describe('AuthService.register', () => {
  it('registers a grameen_bazaar_vendor in the Grameen Bazaar company', async () => {
    const post = jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, data: { id: 'u1', email: 'v@example.com' } } });
    const out = await signup();
    expect(out.success).toBe(true);
    const [url, body] = post.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/registration$/);
    expect(body).toMatchObject({
      roleName: 'grameen_bazaar_vendor', companyId: COMPANY,
      email: 'v@example.com', phone: '+8801712345678', firstName: 'Test', lastName: 'Vendor',
    });
  });

  it('ignores a role sent by the client', async () => {
    const post = jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, data: { id: 'u1' } } });
    await signup({ roleName: 'admin' });
    expect(post.mock.calls[0][1].roleName).toBe('grameen_bazaar_vendor');
  });

  it('fails clearly when the company is not configured', async () => {
    delete process.env.GRAMEEN_BAZAAR_ID;
    const post = jest.spyOn(axios, 'post');
    await expect(signup()).rejects.toThrow();
    expect(post).not.toHaveBeenCalled();
  });
});

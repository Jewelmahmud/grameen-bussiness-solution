/** Phase 2: GiLab trusted-app calls (account lookup, role grant, registration) with axios mocked. */
jest.mock('axios');
const axios = require('axios');
const Gilab = require('../src/auth/gilabAppClient');

const ID = '33333333-3333-4333-8333-333333333333';

beforeEach(() => {
  jest.resetAllMocks();
  process.env.GILAB_APP_ID = 'app-1';
  process.env.GILAB_APP_SECRET = 'secret-1';
  process.env.GRAMEEN_BAZAAR_ID = 'company-1';
});

describe('configuration', () => {
  it('refuses with 503 when the app id or secret is missing', async () => {
    delete process.env.GILAB_APP_SECRET;
    await expect(Gilab.lookup('01711111111', '1.2.3.4')).rejects.toMatchObject({ statusCode: 503 });
    expect(axios.post).not.toHaveBeenCalled();
  });
});

describe('lookup', () => {
  it('posts the phone in GiLab form with the trusted-app headers and returns the person', async () => {
    axios.post.mockResolvedValue({ data: { success: true, data: { id: ID, firstName: 'রহিম', lastName: 'মিয়া', phone: '01711111111', email: null } } });
    const u = await Gilab.lookup('+880 1711-111111', '10.0.0.9');
    expect(u).toEqual({ id: ID, firstName: 'রহিম', lastName: 'মিয়া', phone: '01711111111', email: null });
    const [url, body, config] = axios.post.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/apps\/users\/lookup$/);
    expect(body).toMatchObject({ phone: '01711111111' });
    expect(config.headers).toMatchObject({ 'X-Application-ID': 'app-1', 'X-Client-Secret': 'secret-1', 'X-End-User-IP': '10.0.0.9' });
  });

  it('answers null for USER_NOT_FOUND', async () => {
    axios.post.mockRejectedValue({ response: { status: 404, data: { error: { code: 'USER_NOT_FOUND' } } } });
    expect(await Gilab.lookup('01711111111', '1.1.1.1')).toBeNull();
  });

  it('turns any other failure into a 502 without leaking the secret', async () => {
    axios.post.mockRejectedValue({ response: { status: 500, data: {} }, message: 'boom secret-1' });
    await expect(Gilab.lookup('01711111111', '1.1.1.1')).rejects.toMatchObject({ statusCode: 502 });
  });
});

describe('grantRole', () => {
  it('grants saas_user to the account', async () => {
    axios.post.mockResolvedValue({ status: 201, data: { success: true, data: { role: 'saas_user', created: true } } });
    await Gilab.grantRole(ID, '1.1.1.1');
    const [url, body] = axios.post.mock.calls[0];
    expect(url).toMatch(new RegExp(`/api/v1/apps/users/${ID}/roles$`));
    expect(body).toMatchObject({ roleName: 'saas_user' });
  });
});

describe('register', () => {
  it('creates a saas_user in the Grameen Bazaar company', async () => {
    axios.post.mockResolvedValue({ data: { success: true, data: { id: ID } } });
    const id = await Gilab.register({ firstName: 'রহিম', lastName: 'মিয়া', phone: '01711111111', email: 'r@x.com', password: 'Passw0rd!' });
    expect(id).toBe(ID);
    const [url, body] = axios.post.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/registration$/);
    expect(body).toMatchObject({ roleName: 'saas_user', companyId: 'company-1', phone: '01711111111' });
  });

  it('shows the auth server\'s own message when it refuses', async () => {
    axios.post.mockRejectedValue({ response: { status: 400, data: { message: 'Password too weak' } } });
    await expect(Gilab.register({ firstName: 'a', lastName: 'b', phone: '01711111111', password: 'x' })).rejects.toMatchObject({ statusCode: 400, message: 'Password too weak' });
  });
});

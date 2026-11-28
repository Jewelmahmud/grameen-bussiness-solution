import { createGilabApi, normalizeBdPhone, GilabError } from '../gilab';

const TOKENS = { accessToken: 'acc', refreshToken: 'ref', expiresIn: 900 };
const USER = { id: 'u-1', firstName: 'Rahima', phone: '01712345678', roles: [{ name: 'customer' }] };

const fakeHttp = (data = {}) => ({ post: jest.fn().mockResolvedValue({ data }), get: jest.fn().mockResolvedValue({ data }) });
const gilabError = (status, code, message) => ({ response: { status, data: { success: false, error: { code, message, statusCode: status } } } });

describe('normalizeBdPhone', () => {
  it.each([
    ['01712345678', '01712345678'],
    ['+8801712345678', '01712345678'],
    ['8801712345678', '01712345678'],
    [' 017-1234 5678 ', '01712345678'],
  ])('%s becomes %s', (input, out) => {
    expect(normalizeBdPhone(input)).toBe(out);
  });

  it('returns null for anything that is not a Bangladeshi mobile number', () => {
    expect(normalizeBdPhone('12345')).toBeNull();
    expect(normalizeBdPhone('rahima@example.com')).toBeNull();
  });
});

describe('sign-in API (the Grameen Business backend, which talks to GiLab)', () => {
  it('logs in with a phone number', async () => {
    const http = fakeHttp({ success: true, user: USER, tokens: TOKENS });
    const result = await createGilabApi(http).login({ identifier: '+8801712345678', password: 'secret12' });
    expect(http.post).toHaveBeenCalledWith('/auth/login', { phone: '01712345678', password: 'secret12' }, { headers: {} });
    expect(result).toEqual({ user: USER, tokens: TOKENS });
  });

  it('logs in with an email address', async () => {
    const http = fakeHttp({ success: true, user: USER, tokens: TOKENS });
    await createGilabApi(http).login({ identifier: 'Rahima@Example.com ', password: 'secret12' });
    expect(http.post.mock.calls[0][1]).toEqual({ email: 'rahima@example.com', password: 'secret12' });
  });

  it('turns server errors into a GilabError with the code and server message', async () => {
    const http = { post: jest.fn().mockRejectedValue(gilabError(401, 'VERIFICATION_REQUIRED', 'ফোন যাচাই করুন')) };
    const error = await createGilabApi(http).login({ identifier: '01712345678', password: 'x' }).catch((e) => e);
    expect(error).toBeInstanceOf(GilabError);
    expect(error.code).toBe('VERIFICATION_REQUIRED');
    expect(error.status).toBe(401);
    expect(error.message).toBe('ফোন যাচাই করুন');
  });

  it('shows the backend message when there is no GiLab error code', async () => {
    const http = { post: jest.fn().mockRejectedValue({ response: { status: 429, data: { success: false, code: 'RATE_LIMITED', message: 'পরে চেষ্টা করুন' } } }) };
    const error = await createGilabApi(http).login({ identifier: '01712345678', password: 'x' }).catch((e) => e);
    expect(error).toMatchObject({ code: 'RATE_LIMITED', status: 429, message: 'পরে চেষ্টা করুন' });
  });

  it('reports a network failure as NETWORK_ERROR', async () => {
    const http = { post: jest.fn().mockRejectedValue(new Error('Network Error')) };
    const error = await createGilabApi(http).login({ identifier: '01712345678', password: 'x' }).catch((e) => e);
    expect(error.code).toBe('NETWORK_ERROR');
  });

  it('registers a shopper with a normalised phone number', async () => {
    const http = fakeHttp({ success: true, user: { ...USER, status: 'PENDING_VERIFICATION' } });
    await createGilabApi(http).register({
      phone: '+8801712345678', password: 'secret12', firstName: 'Rahima', lastName: 'Begum', email: '',
    });
    expect(http.post).toHaveBeenCalledWith(
      '/auth/register/customer',
      { phone: '01712345678', password: 'secret12', firstName: 'Rahima', lastName: 'Begum' },
      { headers: {} },
    );
  });

  it('rejects registration with an invalid phone before calling the server', async () => {
    const http = fakeHttp();
    const error = await createGilabApi(http).register({ phone: '123', password: 'secret12' }).catch((e) => e);
    expect(error.code).toBe('INVALID_PHONE');
    expect(http.post).not.toHaveBeenCalled();
  });

  it('verifies a phone with the SMS code', async () => {
    const http = fakeHttp({ success: true });
    await createGilabApi(http).verifyPhone({ phone: '01712345678', code: '1234' });
    expect(http.post).toHaveBeenCalledWith('/auth/verify-phone', { phone: '01712345678', code: '1234' }, { headers: {} });
  });

  it('resends the phone code', async () => {
    const http = fakeHttp({ success: true });
    await createGilabApi(http).resendPhoneCode('01712345678');
    expect(http.post).toHaveBeenCalledWith('/auth/resend-verification', { type: 'phone', phone: '01712345678' }, { headers: {} });
  });

  it('refreshes the access token and keeps the same refresh token', async () => {
    const http = fakeHttp({ success: true, tokens: { accessToken: 'acc2', expiresIn: 900 } });
    await expect(createGilabApi(http).refresh('ref')).resolves.toEqual({ accessToken: 'acc2', refreshToken: 'ref', expiresIn: 900 });
    expect(http.post).toHaveBeenCalledWith('/auth/refresh', { refreshToken: 'ref' }, { headers: {} });
  });

  it('logs out by ending the session of the refresh token', async () => {
    const http = fakeHttp({ success: true });
    await createGilabApi(http).logout({ accessToken: 'acc', refreshToken: 'ref' });
    expect(http.post).toHaveBeenCalledWith('/auth/logout', { refreshToken: 'ref' }, {
      headers: { Authorization: 'Bearer acc' },
    });
  });

  it('loads the current user', async () => {
    const http = fakeHttp({ success: true, user: USER });
    await expect(createGilabApi(http).me('acc')).resolves.toEqual(USER);
    expect(http.get).toHaveBeenCalledWith('/auth/me', { headers: { Authorization: 'Bearer acc' } });
  });
});

describe('storefront servers', () => {
  it('uses the Grameen Business API for sign-in and shopping, and no other server', () => {
    const axios = require('axios');
    const create = jest.spyOn(axios, 'create');
    jest.isolateModules(() => {
      jest.doMock('axios', () => axios);
      require('../index');
    });
    const servers = create.mock.calls.map(([config]) => config.baseURL);
    expect(servers.length).toBeGreaterThanOrEqual(2);
    expect(new Set(servers)).toEqual(new Set(['http://localhost:3040/api/v1']));
    create.mockRestore();
  });
});

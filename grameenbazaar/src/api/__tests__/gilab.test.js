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

describe('GiLab API', () => {
  const app = 'app-123';

  it('logs in with a phone number and sends the application id', async () => {
    const http = fakeHttp({ success: true, user: USER, tokens: TOKENS });
    const result = await createGilabApi(http, app).login({ identifier: '+8801712345678', password: 'secret12' });
    expect(http.post).toHaveBeenCalledWith(
      '/oauth/login',
      { phone: '01712345678', password: 'secret12' },
      { headers: { 'X-Application-ID': app } },
    );
    expect(result).toEqual({ user: USER, tokens: TOKENS });
  });

  it('logs in with an email address', async () => {
    const http = fakeHttp({ success: true, user: USER, tokens: TOKENS });
    await createGilabApi(http, app).login({ identifier: 'Rahima@Example.com ', password: 'secret12' });
    expect(http.post.mock.calls[0][1]).toEqual({ email: 'rahima@example.com', password: 'secret12' });
  });

  it('turns GiLab errors into a GilabError with the code and server message', async () => {
    const http = { post: jest.fn().mockRejectedValue(gilabError(401, 'VERIFICATION_REQUIRED', 'ফোন যাচাই করুন')) };
    const error = await createGilabApi(http, app).login({ identifier: '01712345678', password: 'x' }).catch((e) => e);
    expect(error).toBeInstanceOf(GilabError);
    expect(error.code).toBe('VERIFICATION_REQUIRED');
    expect(error.status).toBe(401);
    expect(error.message).toBe('ফোন যাচাই করুন');
  });

  it('reports a network failure as NETWORK_ERROR', async () => {
    const http = { post: jest.fn().mockRejectedValue(new Error('Network Error')) };
    const error = await createGilabApi(http, app).login({ identifier: '01712345678', password: 'x' }).catch((e) => e);
    expect(error.code).toBe('NETWORK_ERROR');
  });

  it('registers a shopper with a normalised phone number', async () => {
    const http = fakeHttp({ success: true, user: { ...USER, status: 'PENDING_VERIFICATION' } });
    await createGilabApi(http, app).register({
      phone: '+8801712345678', password: 'secret12', firstName: 'Rahima', lastName: 'Begum', email: '',
    });
    expect(http.post).toHaveBeenCalledWith(
      '/oauth/register',
      { phone: '01712345678', password: 'secret12', firstName: 'Rahima', lastName: 'Begum' },
      { headers: { 'X-Application-ID': app } },
    );
  });

  it('rejects registration with an invalid phone before calling GiLab', async () => {
    const http = fakeHttp();
    const error = await createGilabApi(http, app).register({ phone: '123', password: 'secret12' }).catch((e) => e);
    expect(error.code).toBe('INVALID_PHONE');
    expect(http.post).not.toHaveBeenCalled();
  });

  it('verifies a phone with the SMS code', async () => {
    const http = fakeHttp({ success: true });
    await createGilabApi(http, app).verifyPhone({ phone: '01712345678', code: '1234' });
    expect(http.post).toHaveBeenCalledWith('/oauth/verify-phone', { phone: '01712345678', code: '1234' }, { headers: { 'X-Application-ID': app } });
  });

  it('resends the phone code', async () => {
    const http = fakeHttp({ success: true });
    await createGilabApi(http, app).resendPhoneCode('01712345678');
    expect(http.post).toHaveBeenCalledWith('/oauth/resend-verification', { type: 'phone', phone: '01712345678' }, { headers: { 'X-Application-ID': app } });
  });

  it('refreshes the access token and keeps the same refresh token', async () => {
    const http = fakeHttp({ success: true, tokens: { accessToken: 'acc2', expiresIn: 900 } });
    await expect(createGilabApi(http, app).refresh('ref')).resolves.toEqual({ accessToken: 'acc2', refreshToken: 'ref', expiresIn: 900 });
    expect(http.post).toHaveBeenCalledWith('/oauth/refresh', { refreshToken: 'ref' }, { headers: { 'X-Application-ID': app } });
  });

  it('logs out by ending the session of the refresh token', async () => {
    const http = fakeHttp({ success: true });
    await createGilabApi(http, app).logout({ accessToken: 'acc', refreshToken: 'ref' });
    expect(http.post).toHaveBeenCalledWith('/oauth/logout', { refreshToken: 'ref' }, {
      headers: { 'X-Application-ID': app, Authorization: 'Bearer acc' },
    });
  });

  it('loads the current user', async () => {
    const http = fakeHttp({ success: true, data: USER });
    await expect(createGilabApi(http, app).me('acc')).resolves.toEqual(USER);
    expect(http.get).toHaveBeenCalledWith('/oauth/me', { headers: { 'X-Application-ID': app, Authorization: 'Bearer acc' } });
  });
});

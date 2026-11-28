/**
 * The Grameen Bazaar storefront signs in through this backend, never directly with GiLab:
 * phone or email login, customer (not vendor) registration, logout that ends the session,
 * and GiLab's trusted-server headers so failed logins are limited per shopper.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const axios = require('axios');
const request = require('supertest');
const createApp = require('../src/app');
const authService = require('../src/services/authService');
const UserModel = require('../src/models/UserModel');
const BusinessModel = require('../src/models/BusinessModel');

const ENV_KEYS = ['GILAB_APPLICATION_ID', 'GILAB_CLIENT_SECRET', 'TRUST_PROXY_HOPS', 'AUTH_JWT_SECRET', 'GRAMEEN_BAZAAR_ID'];
const OLD = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const APP_ID = '11111111-2222-4333-8444-0000000000aa';
const TOKENS = { accessToken: 'acc', refreshToken: 'ref', expiresIn: 900 };
const USER = { id: 'u-1', firstName: 'Rahima', phone: '01712345678', roles: [{ name: 'customer' }] };

let post;

beforeEach(() => {
  ENV_KEYS.forEach((k) => delete process.env[k]);
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(UserModel, 'upsertUserCache').mockResolvedValue({});
  jest.spyOn(BusinessModel, 'getTenantDetails').mockResolvedValue(null);
  post = jest.spyOn(axios, 'post').mockResolvedValue({ status: 200, data: { success: true, user: USER, tokens: TOKENS } });
});

afterEach(() => jest.restoreAllMocks());

afterAll(() => {
  ENV_KEYS.forEach((k) => {
    if (OLD[k] === undefined) delete process.env[k];
    else process.env[k] = OLD[k];
  });
});

const api = () => request(createApp());
const sentUrl = () => post.mock.calls[0][0];
const sentBody = () => post.mock.calls[0][1];
const sentHeaders = () => post.mock.calls[0][2].headers;

describe('POST /api/v1/auth/login', () => {
  it('signs in with a phone number, sent to GiLab in local form', async () => {
    const res = await api().post('/api/v1/auth/login').send({ phone: '+8801712345678', password: 'secret12' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, user: USER, tokens: TOKENS });
    expect(sentUrl()).toMatch(/\/oauth\/login$/);
    expect(sentBody()).toEqual({ phone: '01712345678', password: 'secret12' });
  });

  it('still signs in with an email address', async () => {
    const res = await api().post('/api/v1/auth/login').send({ email: 'v@example.com', password: 'secret12' });
    expect(res.status).toBe(200);
    expect(sentBody()).toEqual({ email: 'v@example.com', password: 'secret12' });
  });

  it('keeps password characters as typed', async () => {
    await api().post('/api/v1/auth/login').send({ phone: '01712345678', password: 'a#b;--c<d' });
    expect(sentBody().password).toBe('a#b;--c<d');
  });

  it('needs an email or a phone number, without calling GiLab', async () => {
    const res = await api().post('/api/v1/auth/login').send({ password: 'secret12' });
    expect(res.status).toBe(400);
    expect(post).not.toHaveBeenCalled();
  });

  it('passes GiLab\'s "verify your phone" answer through', async () => {
    const body = { success: false, error: { code: 'VERIFICATION_REQUIRED', message: 'verify first' } };
    post.mockRejectedValue({ response: { status: 403, data: body } });
    const res = await api().post('/api/v1/auth/login').send({ phone: '01712345678', password: 'secret12' });
    expect(res.status).toBe(403);
    expect(res.body).toEqual(body);
  });
});

describe('POST /api/v1/auth/register/customer', () => {
  const shopper = { firstName: 'Rahima', lastName: 'Begum', phone: '+8801712345678', password: 'secret12' };

  it('registers a GiLab customer without a login', async () => {
    post.mockResolvedValue({ status: 201, data: { success: true, user: USER } });
    const res = await api().post('/api/v1/auth/register/customer').send(shopper);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ success: true, user: USER });
    expect(sentUrl()).toMatch(/\/oauth\/register$/);
    expect(sentBody()).toEqual({ ...shopper, phone: '01712345678' });
  });

  it('forwards the optional email and drops any role or company the client sends', async () => {
    await api().post('/api/v1/auth/register/customer').send({
      ...shopper, email: 'r@example.com', roleName: 'admin', companyId: APP_ID, isStaff: true, applicationId: APP_ID,
    });
    expect(sentBody()).toEqual({ ...shopper, phone: '01712345678', email: 'r@example.com' });
  });

  it('rejects a short password before calling GiLab', async () => {
    const res = await api().post('/api/v1/auth/register/customer').send({ ...shopper, password: 'short' });
    expect(res.status).toBe(400);
    expect(post).not.toHaveBeenCalled();
  });

  it('shows GiLab\'s reason when registration is refused', async () => {
    post.mockRejectedValue({ response: { status: 409, data: { success: false, error: { code: 'USER_EXISTS', message: 'Phone already registered' } } } });
    const res = await api().post('/api/v1/auth/register/customer').send(shopper);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'USER_EXISTS', message: 'Phone already registered' });
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('passes the refresh token to GiLab so the session ends', async () => {
    process.env.AUTH_JWT_SECRET = '';
    jest.spyOn(authService, 'getProfile').mockResolvedValue(USER);
    post.mockResolvedValue({ data: { success: true } });
    const res = await api().post('/api/v1/auth/logout').set('Authorization', 'Bearer acc-logout').send({ refreshToken: 'ref' });
    expect(res.status).toBe(200);
    expect(sentUrl()).toMatch(/\/oauth\/logout$/);
    expect(sentBody()).toEqual({ refreshToken: 'ref' });
    expect(sentHeaders().Authorization).toBe('Bearer acc-logout');
  });
});

describe('GiLab trusted server client', () => {
  const trusted = () => {
    process.env.GILAB_APPLICATION_ID = APP_ID;
    process.env.GILAB_CLIENT_SECRET = 'test-client-secret';
  };
  const login = (headers = {}) => api().post('/api/v1/auth/login').set(headers).send({ phone: '01712345678', password: 'secret12' });

  it('names the shopper\'s address and the application when configured', async () => {
    trusted();
    await login();
    expect(sentHeaders()).toMatchObject({ 'X-Application-ID': APP_ID, 'X-Client-Secret': 'test-client-secret' });
    expect(sentHeaders()['X-End-User-IP']).toMatch(/127\.0\.0\.1|::1/);
    expect(sentBody().applicationId).toBe(APP_ID);
  });

  it('ignores a forged X-Forwarded-For unless a proxy is trusted', async () => {
    trusted();
    await login({ 'X-Forwarded-For': '203.0.113.9' });
    expect(sentHeaders()['X-End-User-IP']).not.toBe('203.0.113.9');
  });

  it('reads the address behind a trusted proxy', async () => {
    trusted();
    process.env.TRUST_PROXY_HOPS = '1';
    await login({ 'X-Forwarded-For': '203.0.113.9' });
    expect(sentHeaders()['X-End-User-IP']).toBe('203.0.113.9');
  });

  it('sends no secret when only half configured', async () => {
    process.env.GILAB_CLIENT_SECRET = 'test-client-secret';
    await login();
    expect(sentHeaders()).not.toHaveProperty('X-Client-Secret');
    expect(sentHeaders()).not.toHaveProperty('X-End-User-IP');
    expect(sentBody()).not.toHaveProperty('applicationId');
  });

  it.each([
    ['/api/v1/auth/refresh', { refreshToken: 'ref' }],
    ['/api/v1/auth/verify-phone', { phone: '01712345678', code: '1234' }],
    ['/api/v1/auth/resend-verification', { type: 'phone', phone: '01712345678' }],
    ['/api/v1/auth/register/customer', { firstName: 'R', lastName: 'B', phone: '01712345678', password: 'secret12' }],
  ])('names the shopper\'s address on %s', async (path, body) => {
    trusted();
    await api().post(path).send(body);
    expect(sentHeaders()['X-End-User-IP']).toBeTruthy();
  });

  it('names the shopper\'s address when checking their token', async () => {
    trusted();
    const get = jest.spyOn(axios, 'get').mockResolvedValue({ data: { success: true, data: USER } });
    await api().get('/api/v1/auth/me').set('Authorization', 'Bearer acc-profile');
    expect(get.mock.calls[0][1].headers['X-End-User-IP']).toBeTruthy();
  });
});

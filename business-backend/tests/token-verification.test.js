jest.mock('../src/config/database', () => require('./helpers/noDb'));

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const authService = require('../src/services/authService');
const AuthMiddleware = require('../src/middleware/authMiddleware');
const TokenVerifier = require('../src/auth/tokenVerifier');

const SECRET = 'gilab-shared-secret-for-tests';
const USER = '11111111-1111-4111-8111-111111111111';

/** Same shape GiLab's authService.generateAccessToken produces. */
function gilabToken(overrides = {}, secret = SECRET) {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign({
    sub: USER,
    iss: 'grameen-auth-server',
    aud: 'grameen-applications',
    iat: now,
    nbf: now,
    exp: now + 900,
    jti: 'j1',
    roles: ['grameen_business_tenant'],
    permissions: [],
    ...overrides,
  }, secret);
}

function probeApp() {
  const app = express();
  app.use(AuthMiddleware.attachUserFromToken);
  app.get('/me', AuthMiddleware.requireAuth, (req, res) => res.json(req.user));
  app.get('/profile', AuthMiddleware.requireAuth, AuthMiddleware.loadProfile, (req, res) => res.json(req.user));
  return app;
}

const saved = {};
beforeEach(() => {
  for (const k of ['AUTH_JWT_SECRET', 'AUTH_JWT_ISSUER', 'AUTH_JWT_AUDIENCE', 'JWT_SECRET']) saved[k] = process.env[k];
  delete process.env.AUTH_JWT_ISSUER;
  delete process.env.AUTH_JWT_AUDIENCE;
  delete process.env.JWT_SECRET;
  AuthMiddleware.clearCaches();
});
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  jest.restoreAllMocks();
});

describe('TokenVerifier.verify (GiLab HS256 access tokens)', () => {
  const opts = { secret: SECRET, issuer: 'grameen-auth-server', audience: 'grameen-applications' };

  it('returns the user id and roles from a valid token', () => {
    expect(TokenVerifier.verify(gilabToken(), opts)).toEqual({
      id: USER,
      roles: [{ name: 'grameen_business_tenant' }],
      permissions: [],
      tokenExpiresAt: expect.any(Number),
    });
  });

  it.each([
    ['a wrong secret', () => gilabToken({}, 'other-secret')],
    ['a wrong issuer', () => gilabToken({ iss: 'someone-else' })],
    ['a wrong audience', () => gilabToken({ aud: 'other-app' })],
    ['an expired token', () => gilabToken({ exp: Math.floor(Date.now() / 1000) - 5 })],
    ['a not-yet-valid token', () => gilabToken({ nbf: Math.floor(Date.now() / 1000) + 600 })],
    ['a token without sub', () => gilabToken({ sub: undefined })],
    ['an unsigned token', () => `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: USER, iss: 'grameen-auth-server', aud: 'grameen-applications' })).toString('base64url')}.`],
  ])('rejects %s', (_, make) => {
    expect(() => TokenVerifier.verify(make(), opts)).toThrow();
  });

  it('honours a custom issuer and audience', () => {
    const token = gilabToken({ iss: 'gilab', aud: 'grameen-business' });
    expect(TokenVerifier.verify(token, { secret: SECRET, issuer: 'gilab', audience: 'grameen-business' }).id).toBe(USER);
  });
});

describe('attachUserFromToken with AUTH_JWT_SECRET set (local verification)', () => {
  beforeEach(() => { process.env.AUTH_JWT_SECRET = SECRET; });

  it('authenticates a valid GiLab token without calling the auth server', async () => {
    const me = jest.spyOn(authService, 'getProfile');
    const res = await request(probeApp()).get('/me').set('Authorization', `Bearer ${gilabToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(USER);
    expect(me).not.toHaveBeenCalled();
  });

  it('rejects an invalid token without calling the auth server', async () => {
    const me = jest.spyOn(authService, 'getProfile');
    const res = await request(probeApp()).get('/me').set('Authorization', `Bearer ${gilabToken({}, 'x')}`);
    expect(res.status).toBe(401);
    expect(me).not.toHaveBeenCalled();
  });
});

describe('attachUserFromToken without AUTH_JWT_SECRET (auth server /oauth/me)', () => {
  beforeEach(() => { delete process.env.AUTH_JWT_SECRET; });

  it('asks the auth server once per token and caches the answer', async () => {
    const me = jest.spyOn(authService, 'getProfile').mockResolvedValue({ id: USER, roles: [{ name: 'admin' }] });
    const app = probeApp();
    const token = gilabToken();
    const a = await request(app).get('/me').set('Authorization', `Bearer ${token}`);
    const b = await request(app).get('/me').set('Authorization', `Bearer ${token}`);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(me).toHaveBeenCalledTimes(1);
  });

  it('does not cache failures', async () => {
    const me = jest.spyOn(authService, 'getProfile').mockRejectedValue(new Error('down'));
    const app = probeApp();
    await request(app).get('/me').set('Authorization', 'Bearer t');
    const res = await request(app).get('/me').set('Authorization', 'Bearer t');
    expect(res.status).toBe(401);
    expect(me).toHaveBeenCalledTimes(2);
  });

  it('does not trust a token signed with the backend JWT_SECRET', async () => {
    process.env.JWT_SECRET = 'backend-own-secret';
    jest.spyOn(authService, 'getProfile').mockRejectedValue(new Error('invalid'));
    const res = await request(probeApp()).get('/me')
      .set('Authorization', `Bearer ${gilabToken({}, 'backend-own-secret')}`);
    expect(res.status).toBe(401);
  });
});

describe('loadProfile (company assignments are not in the token)', () => {
  beforeEach(() => { process.env.AUTH_JWT_SECRET = SECRET; });

  it('adds the GiLab profile roles with company assignments to req.user', async () => {
    jest.spyOn(authService, 'getProfile').mockResolvedValue({
      id: USER,
      firstName: 'Rahim',
      roles: [{ name: 'grameen_business_tenant', assignment: { companyId: 'c-1', isActive: true } }],
    });
    const res = await request(probeApp()).get('/profile').set('Authorization', `Bearer ${gilabToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.firstName).toBe('Rahim');
    expect(res.body.roles[0].assignment.companyId).toBe('c-1');
  });

  it('keeps the verified user id even if the profile answers with another id', async () => {
    jest.spyOn(authService, 'getProfile').mockResolvedValue({ id: 'someone-else', roles: [] });
    const res = await request(probeApp()).get('/profile').set('Authorization', `Bearer ${gilabToken()}`);
    expect(res.body.id).toBe(USER);
  });

  it('caches the profile per user', async () => {
    const me = jest.spyOn(authService, 'getProfile').mockResolvedValue({ id: USER, roles: [] });
    const app = probeApp();
    await request(app).get('/profile').set('Authorization', `Bearer ${gilabToken({ jti: 'a' })}`);
    await request(app).get('/profile').set('Authorization', `Bearer ${gilabToken({ jti: 'b' })}`);
    expect(me).toHaveBeenCalledTimes(1);
  });

  it('answers 502 when the auth server cannot give the profile', async () => {
    jest.spyOn(authService, 'getProfile').mockRejectedValue(new Error('down'));
    const res = await request(probeApp()).get('/profile').set('Authorization', `Bearer ${gilabToken()}`);
    expect(res.status).toBe(502);
  });
});

jest.mock('../src/config/database', () => require('./helpers/noDb'));

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const AuthMiddleware = require('../src/middleware/authMiddleware');
const createApp = require('../src/app');
const { authServerRejects, authServerReturns, user, bearer, USER_A } = require('./helpers/auth');

/** Tiny app that only exercises the auth middleware chain. */
function probeApp() {
  const app = express();
  app.use(express.json());
  app.use(AuthMiddleware.attachUserFromToken);
  app.post('/admin-only', AuthMiddleware.requireRoles(['admin', 'super_admin']), (req, res) =>
    res.json({ ok: true, userId: req.user.id }));
  app.post('/any-user', AuthMiddleware.requireAuth, (req, res) =>
    res.json({ ok: true, userId: req.user.id }));
  return app;
}

const SECRET = 'test-secret-for-unit-tests';
const forgedAdmin = { id: USER_A, roles: [{ name: 'super_admin' }] };

describe('identity cannot be forged', () => {
  const GILAB = { issuer: 'grameen-auth-server', audience: 'grameen-applications' };
  let savedSecret;
  beforeEach(() => {
    savedSecret = process.env.AUTH_JWT_SECRET;
    process.env.AUTH_JWT_SECRET = SECRET;
    AuthMiddleware.clearCaches();
    authServerRejects();
  });
  afterEach(() => {
    process.env.AUTH_JWT_SECRET = savedSecret;
    jest.restoreAllMocks();
  });

  describe('body.user is never an identity source', () => {
    it('requireAuth rejects a request whose only identity is body.user', async () => {
      const res = await request(probeApp()).post('/any-user').send({ user: forgedAdmin });
      expect(res.status).toBe(401);
    });

    it('requireRoles rejects a forged super_admin in body.user', async () => {
      const res = await request(probeApp()).post('/admin-only').send({ user: forgedAdmin });
      expect(res.status).toBe(401);
    });

    it('a body.user does not override the real authenticated user', async () => {
      const res = await request(probeApp())
        .post('/admin-only')
        .set(bearer(USER_A, 'customer'))
        .send({ user: forgedAdmin });
      expect(res.status).toBe(403);
    });

    it('POST /api/v1/onboarding/business with only a body user is 401 and never reaches the database', async () => {
      const pool = require('../src/config/database');
      const res = await request(createApp()).post('/api/v1/onboarding/business').send({ user: forgedAdmin });
      expect(res.status).toBe(401);
      expect(pool.query).not.toHaveBeenCalled();
    });
  });

  describe('tokens must be verified', () => {
    it('rejects an unsigned (alg none) token claiming super_admin', async () => {
      const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(JSON.stringify({ sub: USER_A, roles: ['super_admin'] })).toString('base64url');
      const res = await request(probeApp())
        .post('/admin-only')
        .set('Authorization', `Bearer ${header}.${payload}.`);
      expect(res.status).toBe(401);
    });

    it('rejects a token signed with the wrong secret', async () => {
      const token = jwt.sign({ sub: USER_A, roles: ['super_admin'] }, 'attacker-secret');
      const res = await request(probeApp()).post('/admin-only').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
    });

    it('rejects a wrongly signed token with no roles instead of defaulting to super_admin', async () => {
      const token = jwt.sign({ sub: USER_A }, 'attacker-secret');
      const res = await request(probeApp()).post('/admin-only').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
    });

    it('rejects an expired token signed with the right secret', async () => {
      const token = jwt.sign({ sub: USER_A, roles: ['admin'] }, SECRET, { ...GILAB, expiresIn: -10 });
      const res = await request(probeApp()).post('/admin-only').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
    });

    it('accepts a token properly signed with the configured secret', async () => {
      const token = jwt.sign({ sub: USER_A, roles: ['admin'] }, SECRET, GILAB);
      const res = await request(probeApp()).post('/admin-only').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.userId).toBe(USER_A);
    });

    it('accepts a user the auth server confirms when no local secret is configured', async () => {
      delete process.env.AUTH_JWT_SECRET;
      authServerReturns(user(USER_A, 'admin'));
      const res = await request(probeApp()).post('/admin-only').set('Authorization', 'Bearer x');
      expect(res.status).toBe(200);
    });
  });
});

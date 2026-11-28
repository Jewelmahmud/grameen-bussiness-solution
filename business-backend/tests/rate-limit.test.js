jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const express = require('express');
const createApp = require('../src/app');
const authController = require('../src/controllers/authController');
const { createRateLimiter } = require('../src/middleware/rateLimit');

describe('createRateLimiter (unit)', () => {
  it('allows up to max requests, sets rate-limit headers, then returns 429 with Retry-After', async () => {
    let nowMs = 1_000_000;
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 2,
      now: () => nowMs,
      enforceInTest: true,
    });
    const app = express();
    app.post('/test', limiter, (req, res) => res.json({ ok: true }));

    const r1 = await request(app).post('/test');
    expect(r1.status).toBe(200);
    expect(r1.headers['x-ratelimit-limit']).toBe('2');
    expect(r1.headers['x-ratelimit-remaining']).toBe('1');

    const r2 = await request(app).post('/test');
    expect(r2.status).toBe(200);
    expect(r2.headers['x-ratelimit-remaining']).toBe('0');

    const r3 = await request(app).post('/test');
    expect(r3.status).toBe(429);
    expect(Number(r3.headers['retry-after'])).toBeGreaterThan(0);
    expect(r3.body).toMatchObject({
      success: false,
      code: 'RATE_LIMITED',
    });
    expect(r3.body.message).toMatch(/অনেক বেশি অনুরোধ/);

    // Window expiry resets counter cleanly
    nowMs += 60_001;
    const r4 = await request(app).post('/test');
    expect(r4.status).toBe(200);
    expect(r4.headers['x-ratelimit-remaining']).toBe('1');
  });

  it('tracks separate client keys independently', async () => {
    let nowMs = 2_000_000;
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 1,
      now: () => nowMs,
      keyGenerator: (req) => req.headers['x-client-key'] || 'default',
      enforceInTest: true,
    });
    const app = express();
    app.get('/ping', limiter, (req, res) => res.json({ ok: true }));

    expect((await request(app).get('/ping').set('x-client-key', 'A')).status).toBe(200);
    expect((await request(app).get('/ping').set('x-client-key', 'A')).status).toBe(429);
    expect((await request(app).get('/ping').set('x-client-key', 'B')).status).toBe(200);
  });
});

describe('Route rate limits integration on createApp()', () => {
  const prevEnv = process.env.ENFORCE_RATE_LIMIT;

  beforeEach(() => {
    process.env.ENFORCE_RATE_LIMIT = 'true';
    jest.spyOn(authController, 'login').mockImplementation((req, res) => res.json({ success: true }));
  });

  afterEach(() => {
    if (prevEnv === undefined) delete process.env.ENFORCE_RATE_LIMIT;
    else process.env.ENFORCE_RATE_LIMIT = prevEnv;
    jest.restoreAllMocks();
  });

  it('enforces rate limit on POST /api/v1/auth/login after max requests', async () => {
    const app = createApp();
    let lastStatus = 200;
    for (let i = 0; i < 16; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'user@example.com', password: 'secret123' });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });

  it('enforces rate limit on POST /api/v1/payment/return/success after max requests', async () => {
    const app = createApp();
    let lastStatus = 303;
    for (let i = 0; i < 31; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const res = await request(app)
        .post('/api/v1/payment/return/success')
        .type('form')
        .send({});
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});

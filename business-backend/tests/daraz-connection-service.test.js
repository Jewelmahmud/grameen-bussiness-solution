jest.mock('../src/config/database', () => require('./helpers/noDb'));

const crypto = require('crypto');
const { createConnectionService } = require('../src/daraz/connectionService');
const { DarazError } = require('../src/daraz/client');
const { encryptToken, decryptToken } = require('../src/daraz/tokenCipher');
const { fakeClient } = require('./helpers/fakeClient');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const t0 = new Date('2026-11-29T00:00:00.000Z');
const after = (ms) => new Date(t0.getTime() + ms);

const TENANT = '11111111-1111-4111-8111-111111111111';
const BUSINESS = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const CONNECTION = '44444444-4444-4444-8444-444444444444';
const WAREHOUSE = '55555555-5555-4555-8555-555555555555';
const OTHER_USER = '66666666-6666-4666-8666-666666666666';
const OTHER_TENANT = '77777777-7777-4777-8777-777777777777';
const scope = { tenantUuid: TENANT, businessUuid: BUSINESS };

const KEY = Buffer.alloc(32, 7);
const config = {
  appKey: 'app-key',
  appSecret: 'app-secret-value',
  tokenKey: KEY,
  redirectUri: 'https://erp.test/business/dashboard/daraz/callback',
  authUrl: 'https://api.daraz.com.bd/oauth/authorize',
};

// Characters that change when URL encoded, so an encoded echo is a different string.
const OLD_ACCESS = 'old/access+token=';
const OLD_REFRESH = 'old/refresh+token=';
const NEW_ACCESS = 'new/access+token=';
const NEW_REFRESH = 'new/refresh+token=';

const tokenAnswer = (extra = {}) => ({
  code: '0',
  access_token: NEW_ACCESS,
  refresh_token: NEW_REFRESH,
  expires_in: 7 * 24 * 3600,
  refresh_expires_in: 30 * 24 * 3600,
  ...extra,
});

const sellerAnswer = (extra = {}) => ({
  code: '0',
  data: { seller_id: 900100, name: 'Test Shop #1', short_code: 'BD123', ...extra },
});

const connectionRow = (extra = {}) => ({
  connection_uuid: CONNECTION,
  tenant_uuid: TENANT,
  business_uuid: BUSINESS,
  seller_id: '900100',
  seller_name: 'Test Shop #1',
  short_code: 'BD123',
  access_token_enc: encryptToken(OLD_ACCESS, KEY),
  refresh_token_enc: encryptToken(OLD_REFRESH, KEY),
  access_expires_at: after(30 * MINUTE),
  refresh_expires_at: after(20 * DAY),
  warehouse_uuid: WAREHOUSE,
  stock_buffer: 2,
  status: 'active',
  last_error: null,
  ...extra,
});

/**
 * A service over fakes. `events` records the order of what happened, including each transaction's
 * commit or rollback. The sign-in states behave like daraz.oauth_states: single use, expiring, per user.
 */
function build({ row = null, answers = {} } = {}) {
  const events = [];
  const states = new Map();
  const clock = { now: t0 };
  const db = fakeClient();

  const model = {
    createState: jest.fn(async (state) => {
      states.set(state.stateHash, { ...state, createdAt: clock.now, used: false });
    }),
    consumeState: jest.fn(async ({ stateHash, tenantUuid, userUuid, now }) => {
      const found = states.get(stateHash);
      if (!found || found.used || found.expiresAt <= now
        || found.tenantUuid !== tenantUuid || found.userUuid !== userUuid) return null;
      found.used = true;
      return {
        business_uuid: found.businessUuid, terms_version: found.termsVersion, created_at: found.createdAt,
      };
    }),
    findByBusiness: jest.fn(async () => row),
    primaryWarehouse: jest.fn(async () => WAREHOUSE),
    warehouseBelongs: jest.fn(async (_scope, warehouseUuid) => warehouseUuid === WAREHOUSE),
    listWarehouses: jest.fn(async () => [{ warehouse_uuid: WAREHOUSE, name: 'Main' }]),
    save: jest.fn(async (_db, saved) => {
      events.push('save');
      return {
        connection_uuid: CONNECTION, stock_buffer: 0, status: 'active', last_error: null, ...saved,
      };
    }),
    lockForRefresh: jest.fn(async () => row),
    saveTokens: jest.fn(async () => { events.push('saveTokens'); }),
    recordRefreshError: jest.fn(async () => { events.push('recordRefreshError'); }),
    listDueForRefresh: jest.fn(async () => []),
    updateSettings: jest.fn(async (_scope, settings) => (row
      ? { ...row, warehouse_uuid: settings.warehouseUuid, stock_buffer: settings.stockBuffer }
      : null)),
    remove: jest.fn(async () => { events.push('remove'); return row; }),
  };

  const defaults = {
    '/auth/token/create': tokenAnswer(),
    '/auth/token/refresh': tokenAnswer(),
    '/seller/get': sellerAnswer(),
  };
  const client = {
    call: jest.fn(async ({ path }) => {
      events.push(`call ${path}`);
      const answer = path in answers ? answers[path] : defaults[path];
      if (answer instanceof Error) throw answer;
      return answer;
    }),
  };

  const transaction = jest.fn(async (callback) => {
    events.push('begin');
    try {
      const result = await callback(db);
      events.push('commit');
      return result;
    } catch (error) {
      events.push('rollback');
      throw error;
    }
  });

  const audit = { record: jest.fn(async () => { events.push('audit'); }) };
  const jobs = { enqueue: jest.fn(async () => true) };

  const service = createConnectionService({
    config, client, model, jobs, transaction, audit, now: () => clock.now,
  });

  return { service, model, client, transaction, audit, jobs, db, events, states, clock };
}

const rejection = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the promise to reject');
};

const expectFailure = async (promise, statusCode, code) => {
  const error = await rejection(promise);
  expect(error).toMatchObject({ statusCode, code });
  expect(error.message).toMatch(/[ঀ-৿]/);
  return error;
};

const begin = async (t) => {
  const { authorizeUrl } = await t.service.startConnect({ scope, userId: USER, termsVersion: 'draft-1' });
  return new URL(authorizeUrl).searchParams.get('state');
};

const complete = (t, state, extra = {}) => t.service.completeConnect({
  tenantUuid: TENANT, userId: USER, code: 'sign-in-code', state, ...extra,
});

describe('startConnect', () => {
  it.each([undefined, null, '', 'draft-0', 'DRAFT-1'])('refuses terms version %p', async (termsVersion) => {
    const t = build();
    await expectFailure(
      t.service.startConnect({ scope, userId: USER, termsVersion }), 400, 'DARAZ_TERMS_REQUIRED',
    );
    expect(t.model.createState).not.toHaveBeenCalled();
  });

  it('stores only the hash of a 32-byte random state and sends the plain state to Daraz', async () => {
    const t = build();
    const { authorizeUrl } = await t.service.startConnect({ scope, userId: USER, termsVersion: 'draft-1' });

    const url = new URL(authorizeUrl);
    const state = url.searchParams.get('state');
    expect(`${url.origin}${url.pathname}`).toBe(config.authUrl);
    expect(url.searchParams.get('client_id')).toBe('app-key');
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri);
    expect(state).toMatch(/^[0-9a-f]{64}$/);

    expect(t.model.createState).toHaveBeenCalledTimes(1);
    const stored = t.model.createState.mock.calls[0][0];
    expect(stored).toEqual({
      stateHash: crypto.createHash('sha256').update(state).digest('hex'),
      tenantUuid: TENANT,
      businessUuid: BUSINESS,
      userUuid: USER,
      termsVersion: 'draft-1',
      expiresAt: after(30 * MINUTE),
    });
    expect(JSON.stringify(stored)).not.toContain(state);
  });

  it('makes a new state every time', async () => {
    const t = build();
    expect(await begin(t)).not.toBe(await begin(t));
  });
});

describe('completeConnect', () => {
  it('exchanges the code, reads the seller and saves the connection with encrypted tokens', async () => {
    const t = build();
    const state = await begin(t);
    t.clock.now = after(5 * MINUTE);

    const result = await complete(t, state);

    expect(t.client.call.mock.calls.map(([request]) => request)).toEqual([
      {
        path: '/auth/token/create', method: 'POST', params: { code: 'sign-in-code' }, businessUuid: BUSINESS,
      },
      { path: '/seller/get', accessToken: NEW_ACCESS, businessUuid: BUSINESS },
    ]);

    const [db, saved] = t.model.save.mock.calls[0];
    expect(db).toBe(t.db);
    expect(saved).toEqual({
      tenant_uuid: TENANT,
      business_uuid: BUSINESS,
      seller_id: '900100',
      seller_name: 'Test Shop #1',
      short_code: 'BD123',
      access_token_enc: expect.stringMatching(/^v1\./),
      refresh_token_enc: expect.stringMatching(/^v1\./),
      access_expires_at: after(5 * MINUTE + 7 * DAY),
      refresh_expires_at: after(5 * MINUTE + 30 * DAY),
      warehouse_uuid: WAREHOUSE,
      terms_version: 'draft-1',
      terms_accepted_by: USER,
      terms_accepted_at: t0,
      connected_by_uuid: USER,
    });
    expect(decryptToken(saved.access_token_enc, KEY)).toBe(NEW_ACCESS);
    expect(decryptToken(saved.refresh_token_enc, KEY)).toBe(NEW_REFRESH);
    expect(t.model.primaryWarehouse).toHaveBeenCalledWith(t.db, scope);

    expect(t.audit.record).toHaveBeenCalledWith(t.db, {
      tenantUuid: TENANT,
      businessUuid: BUSINESS,
      actorUuid: USER,
      action: 'daraz.connect',
      entityType: 'daraz_connection',
      entityUuid: CONNECTION,
      details: { sellerId: '900100', shortCode: 'BD123' },
    });

    expect(result).toMatchObject({
      connected: true, businessUuid: BUSINESS, sellerId: '900100', status: 'active', warehouseUuid: WAREHOUSE,
    });
    expect(JSON.stringify(result)).not.toMatch(/token/i);
  });

  it('saves and audits inside one transaction, after the Daraz calls', async () => {
    const t = build();
    await complete(t, await begin(t));
    expect(t.events).toEqual([
      'call /auth/token/create', 'call /seller/get', 'begin', 'save', 'audit', 'commit',
    ]);
  });

  it('serialises completions of one business before reading its current seller', async () => {
    const t = build();
    t.model.findByBusiness.mockImplementation(async (_scope, db) => {
      expect(db.sqls()).toEqual(['SELECT pg_advisory_xact_lock(hashtext($1))']);
      return null;
    });
    await complete(t, await begin(t));
    expect(t.db.log[0].params).toEqual([`daraz.connections:${TENANT}:${BUSINESS}`]);
    expect(t.model.findByBusiness).toHaveBeenCalledWith(scope, t.db);
  });

  it('connects the business that started the sign-in', async () => {
    const t = build();
    const other = '88888888-8888-4888-8888-888888888888';
    const { authorizeUrl } = await t.service.startConnect({
      scope: { tenantUuid: TENANT, businessUuid: other }, userId: USER, termsVersion: 'draft-1',
    });

    const result = await complete(t, new URL(authorizeUrl).searchParams.get('state'), { businessUuid: BUSINESS });

    expect(result.businessUuid).toBe(other);
    expect(t.model.save.mock.calls[0][1].business_uuid).toBe(other);
    expect(t.audit.record.mock.calls[0][1].businessUuid).toBe(other);
    expect(t.client.call.mock.calls.every(([request]) => request.businessUuid === other)).toBe(true);
  });

  it('lets the same seller reconnect', async () => {
    const t = build({ row: connectionRow({ status: 'needs_reconnect' }) });
    await expect(complete(t, await begin(t))).resolves.toMatchObject({ connected: true, status: 'active' });
    expect(t.model.save).toHaveBeenCalledTimes(1);
  });

  it('refuses a state used a second time, without calling Daraz', async () => {
    const t = build();
    const state = await begin(t);
    await complete(t, state);
    t.client.call.mockClear();
    t.model.save.mockClear();

    await expectFailure(complete(t, state), 400, 'DARAZ_STATE_INVALID');
    expect(t.client.call).not.toHaveBeenCalled();
    expect(t.model.save).not.toHaveBeenCalled();
  });

  it('lets only one of two simultaneous completions through', async () => {
    const t = build();
    const state = await begin(t);

    const results = await Promise.allSettled([complete(t, state), complete(t, state)]);

    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((r) => r.status === 'rejected').reason.code).toBe('DARAZ_STATE_INVALID');
    expect(t.client.call).toHaveBeenCalledTimes(2);
    expect(t.model.save).toHaveBeenCalledTimes(1);
  });

  it('refuses an expired state, without calling Daraz', async () => {
    const t = build();
    const state = await begin(t);
    t.clock.now = after(30 * MINUTE);

    await expectFailure(complete(t, state), 400, 'DARAZ_STATE_INVALID');
    expect(t.client.call).not.toHaveBeenCalled();
  });

  it.each([
    ['another user', { userId: OTHER_USER }],
    ['another tenant', { tenantUuid: OTHER_TENANT }],
    ['an unknown state', { state: 'f'.repeat(64) }],
  ])('refuses %s, without calling Daraz', async (_name, change) => {
    const t = build();
    const state = await begin(t);

    await expectFailure(complete(t, state, change), 400, 'DARAZ_STATE_INVALID');
    expect(t.client.call).not.toHaveBeenCalled();
    // The refused attempt does not spend the owner's sign-in.
    await expect(complete(t, state)).resolves.toMatchObject({ connected: true });
  });

  it.each([
    ['state', undefined], ['state', ''], ['state', ['a']], ['code', undefined], ['code', ''], ['code', { a: 1 }],
  ])('refuses a %s of %p and spends nothing', async (name, value) => {
    const t = build();
    const state = await begin(t);

    await expectFailure(complete(t, state, { [name]: value }), 400, 'DARAZ_STATE_INVALID');
    expect(t.model.consumeState).not.toHaveBeenCalled();
    expect(t.client.call).not.toHaveBeenCalled();
  });

  it('reports a seller account that another business uses', async () => {
    const t = build();
    t.model.save.mockRejectedValue(Object.assign(new Error('duplicate key value'), {
      code: '23505', constraint: 'ux_daraz_connections_seller',
    }));

    await expectFailure(complete(t, await begin(t)), 409, 'DARAZ_SELLER_IN_USE');
    expect(t.audit.record).not.toHaveBeenCalled();
    expect(t.events).toContain('rollback');
  });

  it('passes on any other database error', async () => {
    const t = build();
    const failure = Object.assign(new Error('duplicate key value'), { code: '23505', constraint: 'other_index' });
    t.model.save.mockRejectedValue(failure);

    expect(await rejection(complete(t, await begin(t)))).toBe(failure);
  });

  it('refuses a different seller account and saves nothing', async () => {
    const t = build({ row: connectionRow({ seller_id: '111' }) });

    await expectFailure(complete(t, await begin(t)), 409, 'DARAZ_DIFFERENT_SELLER');
    expect(t.model.save).not.toHaveBeenCalled();
    expect(t.audit.record).not.toHaveBeenCalled();
    expect(t.events).toContain('rollback');
  });

  it('passes on a Daraz failure and saves nothing', async () => {
    const failure = new DarazError('Invalid code', { code: 'InvalidCode' });
    const t = build({ answers: { '/auth/token/create': failure } });

    expect(await rejection(complete(t, await begin(t)))).toBe(failure);
    expect(t.transaction).not.toHaveBeenCalled();
  });

  it('refuses a token answer without tokens', async () => {
    const t = build({ answers: { '/auth/token/create': { code: '0' } } });

    await expectFailure(complete(t, await begin(t)), 502, 'DARAZ_API_ERROR');
    expect(t.client.call).toHaveBeenCalledTimes(1);
    expect(t.transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['no data', { code: '0' }],
    ['no seller id', sellerAnswer({ seller_id: undefined })],
    ['an empty seller id', sellerAnswer({ seller_id: '' })],
  ])('refuses a seller answer with %s', async (_name, answer) => {
    const t = build({ answers: { '/seller/get': answer } });

    await expectFailure(complete(t, await begin(t)), 502, 'DARAZ_API_ERROR');
    expect(t.transaction).not.toHaveBeenCalled();
  });
});

describe('getStatus', () => {
  it('answers not connected', async () => {
    const t = build();
    await expect(t.service.getStatus(scope)).resolves.toEqual({
      enabled: true,
      termsVersion: 'draft-1',
      connection: { connected: false },
      warehouses: [{ warehouseUuid: WAREHOUSE, name: 'Main' }],
    });
    expect(t.model.findByBusiness).toHaveBeenCalledWith(scope);
  });

  it('offers only the warehouses of the scoped business', async () => {
    const t = build({ row: connectionRow() });
    t.model.listWarehouses.mockResolvedValue([]);

    await expect(t.service.getStatus(scope)).resolves.toMatchObject({ warehouses: [] });
    expect(t.model.listWarehouses).toHaveBeenCalledWith(scope);
  });

  it('answers not connected while the daraz tables do not exist yet', async () => {
    const t = build();
    t.model.findByBusiness.mockRejectedValue(
      Object.assign(new Error('relation "daraz.connections" does not exist'), { code: '42P01' }),
    );

    await expect(t.service.getStatus(scope)).resolves.toMatchObject({
      connection: { connected: false }, warehouses: [{ warehouseUuid: WAREHOUSE, name: 'Main' }],
    });
  });

  it('passes on any other database error', async () => {
    const t = build();
    const error = Object.assign(new Error('permission denied'), { code: '42501' });
    t.model.findByBusiness.mockRejectedValue(error);

    await expect(t.service.getStatus(scope)).rejects.toBe(error);
  });

  it('shows the connection without any token', async () => {
    const row = connectionRow();
    const t = build({ row });

    const status = await t.service.getStatus(scope);

    expect(status.connection).toMatchObject({ connected: true, sellerId: '900100', stockBuffer: 2 });
    expect(JSON.stringify(status)).not.toContain(row.access_token_enc);
    expect(JSON.stringify(status)).not.toContain(row.refresh_token_enc);
  });
});

describe('updateSettings', () => {
  it.each([0, 5, 100000])('saves a stock buffer of %p', async (stockBuffer) => {
    const t = build({ row: connectionRow() });

    await expect(t.service.updateSettings(scope, { warehouseUuid: WAREHOUSE, stockBuffer }))
      .resolves.toMatchObject({ connected: true, warehouseUuid: WAREHOUSE, stockBuffer });
    expect(t.model.warehouseBelongs).toHaveBeenCalledWith(scope, WAREHOUSE);
    expect(t.model.updateSettings).toHaveBeenCalledWith(scope, { warehouseUuid: WAREHOUSE, stockBuffer });
  });

  it.each([-1, 100001, 1.5, '5', null, undefined, NaN, Infinity])('refuses a stock buffer of %p', async (stockBuffer) => {
    const t = build({ row: connectionRow() });

    await expectFailure(
      t.service.updateSettings(scope, { warehouseUuid: WAREHOUSE, stockBuffer }), 400, 'DARAZ_BAD_SETTINGS',
    );
    expect(t.model.updateSettings).not.toHaveBeenCalled();
  });

  it('refuses a warehouse of another business', async () => {
    const t = build({ row: connectionRow() });

    await expectFailure(
      t.service.updateSettings(scope, { warehouseUuid: OTHER_USER, stockBuffer: 1 }), 400, 'DARAZ_BAD_SETTINGS',
    );
    expect(t.model.updateSettings).not.toHaveBeenCalled();
  });

  it('reports a business that is not connected', async () => {
    const t = build();

    await expectFailure(
      t.service.updateSettings(scope, { warehouseUuid: WAREHOUSE, stockBuffer: 1 }), 404, 'DARAZ_NOT_CONNECTED',
    );
  });
});

describe('disconnect', () => {
  it('removes the connection and writes the audit entry in one transaction', async () => {
    const t = build({ row: connectionRow() });

    await expect(t.service.disconnect(scope, USER)).resolves.toEqual({ disconnected: true });

    expect(t.model.remove).toHaveBeenCalledWith(t.db, scope);
    expect(t.audit.record).toHaveBeenCalledWith(t.db, {
      tenantUuid: TENANT,
      businessUuid: BUSINESS,
      actorUuid: USER,
      action: 'daraz.disconnect',
      entityType: 'daraz_connection',
      entityUuid: CONNECTION,
      details: { sellerId: '900100', shortCode: 'BD123' },
    });
    expect(t.events).toEqual(['begin', 'remove', 'audit', 'commit']);
  });

  it('reports a business that is not connected', async () => {
    const t = build();

    await expectFailure(t.service.disconnect(scope, USER), 404, 'DARAZ_NOT_CONNECTED');
    expect(t.audit.record).not.toHaveBeenCalled();
    expect(t.events).toEqual(['begin', 'remove', 'rollback']);
  });
});

describe('refreshConnection', () => {
  const refresh = (t) => t.service.refreshConnection(CONNECTION);
  const recorded = (t) => {
    expect(t.model.recordRefreshError).toHaveBeenCalledTimes(1);
    const [db, uuid, message, status] = t.model.recordRefreshError.mock.calls[0];
    expect(db).toBe(t.db);
    expect(uuid).toBe(CONNECTION);
    return { message, status };
  };
  const expectNoToken = (text) => {
    for (const token of [OLD_ACCESS, OLD_REFRESH, NEW_ACCESS, NEW_REFRESH, config.appSecret]) {
      expect(text).not.toContain(token);
      expect(text).not.toContain(encodeURIComponent(token));
    }
  };

  it('saves the new tokens and keeps the earlier refresh expiry', async () => {
    const t = build({ row: connectionRow() });

    await expect(refresh(t)).resolves.toBe('refreshed');

    expect(t.model.lockForRefresh).toHaveBeenCalledWith(t.db, CONNECTION);
    expect(t.client.call).toHaveBeenCalledWith({
      path: '/auth/token/refresh', method: 'POST', params: { refresh_token: OLD_REFRESH }, businessUuid: BUSINESS,
    });
    const [db, uuid, tokens] = t.model.saveTokens.mock.calls[0];
    expect(db).toBe(t.db);
    expect(uuid).toBe(CONNECTION);
    expect(decryptToken(tokens.accessTokenEnc, KEY)).toBe(NEW_ACCESS);
    expect(decryptToken(tokens.refreshTokenEnc, KEY)).toBe(NEW_REFRESH);
    expect(tokens.accessExpiresAt).toEqual(after(7 * DAY));
    // Daraz answered 30 days; the stored 20 days are earlier.
    expect(tokens.refreshExpiresAt).toEqual(after(20 * DAY));
    expect(t.model.recordRefreshError).not.toHaveBeenCalled();
  });

  it('takes a refresh expiry that became earlier', async () => {
    const t = build({
      row: connectionRow(),
      answers: { '/auth/token/refresh': tokenAnswer({ refresh_expires_in: 24 * 3600 }) },
    });

    await refresh(t);

    expect(t.model.saveTokens.mock.calls[0][2].refreshExpiresAt).toEqual(after(DAY));
  });

  it('holds the row lock while it calls Daraz and saves', async () => {
    const t = build({ row: connectionRow() });
    await refresh(t);
    expect(t.events).toEqual(['begin', 'call /auth/token/refresh', 'saveTokens', 'commit']);
  });

  it('spends a refresh token once when two workers run together', async () => {
    const row = connectionRow();
    const t = build({ row });
    // FOR UPDATE SKIP LOCKED: the second worker gets nothing while the first holds the row.
    t.model.lockForRefresh.mockResolvedValueOnce(row).mockResolvedValueOnce(null);

    const results = await Promise.all([refresh(t), refresh(t)]);

    expect(results).toEqual(['refreshed', 'skipped']);
    expect(t.client.call).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['gone or locked', null],
    ['not due yet', connectionRow({ access_expires_at: after(61 * MINUTE) })],
    ['already waiting for a reconnect', connectionRow({
      status: 'needs_reconnect', access_expires_at: after(-DAY), refresh_expires_at: null,
    })],
    ['without a refresh token but with a living access token', connectionRow({ refresh_expires_at: null })],
    ['with an ended refresh token but a living access token', connectionRow({ refresh_expires_at: after(-MINUTE) })],
  ])('skips a row that is %s', async (_name, row) => {
    const t = build({ row });

    await expect(refresh(t)).resolves.toBe('skipped');
    expect(t.client.call).not.toHaveBeenCalled();
    expect(t.model.saveTokens).not.toHaveBeenCalled();
    expect(t.model.recordRefreshError).not.toHaveBeenCalled();
  });

  it.each([
    ['ended', after(-MINUTE)],
    ['ending now', t0],
    ['absent', null],
  ])('asks to reconnect when the refresh token is %s and the access token expired', async (_name, expiry) => {
    const t = build({ row: connectionRow({ access_expires_at: t0, refresh_expires_at: expiry }) });

    await expect(refresh(t)).resolves.toBe('needs_reconnect');

    expect(t.client.call).not.toHaveBeenCalled();
    const { message, status } = recorded(t);
    expect(status).toBe('needs_reconnect');
    expect(message).toMatch(/[ঀ-৿]/);
    expect(t.events).toEqual(['begin', 'recordRefreshError', 'commit']);
  });

  it.each(['IllegalRefreshToken', 'IllegalAccessToken'])('asks to reconnect when Daraz answers %s', async (code) => {
    const t = build({
      row: connectionRow(),
      answers: { '/auth/token/refresh': new DarazError('The token is invalid', { code, authFailed: true }) },
    });

    await expect(refresh(t)).resolves.toBe('needs_reconnect');

    const { message, status } = recorded(t);
    expect(status).toBe('needs_reconnect');
    expect(message).toContain('The token is invalid');
    expect(message).toContain(code);
    expect(t.events).toEqual(['begin', 'call /auth/token/refresh', 'recordRefreshError', 'commit']);
  });

  it.each([
    ['our signature is wrong', new DarazError('The request signature is wrong', { code: 'IncompleteSignature' })],
    ['Daraz is busy', new DarazError('Call limit reached', { code: '901', retryable: true })],
    ['the call times out', new DarazError('Daraz request timed out', { retryable: true })],
  ])('keeps the seller connected and records the error when %s', async (_name, failure) => {
    const t = build({ row: connectionRow(), answers: { '/auth/token/refresh': failure } });

    expect(await rejection(refresh(t))).toBe(failure);

    const { message, status } = recorded(t);
    expect(status).toBe('active');
    expect(message).toContain(failure.message);
    expect(t.model.saveTokens).not.toHaveBeenCalled();
    expect(t.events).toEqual(['begin', 'call /auth/token/refresh', 'recordRefreshError', 'commit']);
  });

  it('records the error and commits when the stored token cannot be decrypted', async () => {
    const row = connectionRow({ refresh_token_enc: encryptToken(OLD_REFRESH, Buffer.alloc(32, 9)) });
    const t = build({ row });

    const error = await rejection(refresh(t));

    expect(error).toMatchObject({ statusCode: 500, code: 'DARAZ_TOKEN_UNREADABLE' });
    expect(t.client.call).not.toHaveBeenCalled();
    const { message, status } = recorded(t);
    expect(status).toBe('active');
    expect(message).toBe(error.message);
    expect(message).not.toContain(row.refresh_token_enc);
    expect(t.events).toEqual(['begin', 'recordRefreshError', 'commit']);
  });

  it('records the error and commits when the answer holds no tokens', async () => {
    const t = build({ row: connectionRow(), answers: { '/auth/token/refresh': { code: '0' } } });

    await expectFailure(refresh(t), 502, 'DARAZ_API_ERROR');

    expect(recorded(t).status).toBe('active');
    expect(t.model.saveTokens).not.toHaveBeenCalled();
    expect(t.events).toEqual(['begin', 'call /auth/token/refresh', 'recordRefreshError', 'commit']);
  });

  it.each([false, true])('never stores or rethrows a token Daraz repeats (authFailed %p)', async (authFailed) => {
    const echo = `bad ${OLD_REFRESH} ${encodeURIComponent(OLD_REFRESH)} ${config.appSecret}`;
    const t = build({
      row: connectionRow(),
      answers: { '/auth/token/refresh': new DarazError(echo, { code: 'X', authFailed }) },
    });

    const outcome = await refresh(t).catch((error) => error);

    expectNoToken(recorded(t).message);
    if (!authFailed) expectNoToken(outcome.message);
  });

  it('does not store the text of an unexpected error', async () => {
    const failure = new Error(`boom ${OLD_REFRESH}`);
    const t = build({ row: connectionRow(), answers: { '/auth/token/refresh': failure } });

    const error = await rejection(refresh(t));

    expect(error).toBe(failure);
    expectNoToken(error.message);
    const { message, status } = recorded(t);
    expect(status).toBe('active');
    expect(message).not.toContain('boom');
    expectNoToken(message);
  });

  it('rolls back when the new tokens cannot be saved', async () => {
    const t = build({ row: connectionRow() });
    const failure = new Error('connection lost');
    t.model.saveTokens.mockRejectedValue(failure);

    expect(await rejection(refresh(t))).toBe(failure);

    // The transaction is unusable after a failed statement, so nothing more is written in it.
    expect(t.model.recordRefreshError).not.toHaveBeenCalled();
    expect(t.events).toEqual(['begin', 'call /auth/token/refresh', 'rollback']);
  });
});

describe('enqueueDueRefreshes', () => {
  it('queues one job per connection due within the hour', async () => {
    const t = build();
    t.model.listDueForRefresh.mockResolvedValue([
      { connection_uuid: CONNECTION, business_uuid: BUSINESS },
      { connection_uuid: OTHER_USER, business_uuid: OTHER_TENANT },
    ]);

    await expect(t.service.enqueueDueRefreshes()).resolves.toBe(2);

    expect(t.model.listDueForRefresh).toHaveBeenCalledWith(after(HOUR));
    expect(t.jobs.enqueue.mock.calls.map(([job]) => job)).toEqual([
      {
        kind: 'daraz.refresh_token',
        businessUuid: BUSINESS,
        payload: { connectionUuid: CONNECTION },
        dedupeKey: `refresh:${CONNECTION}`,
      },
      {
        kind: 'daraz.refresh_token',
        businessUuid: OTHER_TENANT,
        payload: { connectionUuid: OTHER_USER },
        dedupeKey: `refresh:${OTHER_USER}`,
      },
    ]);
  });

  it('does not count a job that was already waiting', async () => {
    const t = build();
    t.model.listDueForRefresh.mockResolvedValue([
      { connection_uuid: CONNECTION, business_uuid: BUSINESS },
      { connection_uuid: OTHER_USER, business_uuid: OTHER_TENANT },
    ]);
    t.jobs.enqueue.mockResolvedValueOnce(false);

    await expect(t.service.enqueueDueRefreshes()).resolves.toBe(1);
  });

  it('answers zero when nothing is due', async () => {
    const t = build();
    await expect(t.service.enqueueDueRefreshes()).resolves.toBe(0);
    expect(t.jobs.enqueue).not.toHaveBeenCalled();
  });
});

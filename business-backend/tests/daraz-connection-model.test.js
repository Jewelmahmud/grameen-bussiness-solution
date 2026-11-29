jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const rules = require('../src/daraz/connectionRules');
const DarazConnectionModel = require('../src/models/DarazConnectionModel');
const DarazApiLogModel = require('../src/models/DarazApiLogModel');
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
const scope = { tenantUuid: TENANT, businessUuid: BUSINESS };

const connection = (extra = {}) => ({
  connection_uuid: CONNECTION,
  tenant_uuid: TENANT,
  business_uuid: BUSINESS,
  seller_id: '900100',
  seller_name: 'Test Shop #1',
  short_code: 'BD123',
  access_token_enc: 'v1.access-secret-blob',
  refresh_token_enc: 'v1.refresh-secret-blob',
  access_expires_at: after(2 * DAY),
  refresh_expires_at: after(30 * DAY),
  warehouse_uuid: WAREHOUSE,
  stock_buffer: 2,
  status: 'active',
  last_error: null,
  ...extra,
});

const flat = (sql) => String(sql).replace(/\s+/g, ' ').trim();

/** The only statement sent to the pool, with its parameters. */
const onlyQuery = () => {
  expect(pool.query).toHaveBeenCalledTimes(1);
  const [sql, params] = pool.query.mock.calls[0];
  return { sql: flat(sql), params };
};

const answer = (rows) => pool.query.mockResolvedValueOnce({ rows, rowCount: rows.length });

beforeEach(() => {
  pool.query.mockReset();
  pool.query.mockImplementation(async () => ({ rows: [], rowCount: 0 }));
});

describe('planTokenSet', () => {
  const response = { access_token: 'a', refresh_token: 'r', expires_in: 3600, refresh_expires_in: 7200 };

  it('turns the lifetimes into dates', () => {
    expect(rules.planTokenSet(response, t0)).toEqual({
      accessToken: 'a', refreshToken: 'r', accessExpiresAt: after(HOUR), refreshExpiresAt: after(2 * HOUR),
    });
  });

  it('accepts lifetimes sent as text', () => {
    const tokens = rules.planTokenSet({ ...response, expires_in: '3600', refresh_expires_in: '7200' }, t0);
    expect(tokens.accessExpiresAt).toEqual(after(HOUR));
    expect(tokens.refreshExpiresAt).toEqual(after(2 * HOUR));
  });

  it.each([0, '0', undefined, null])('has no refresh expiry when refresh_expires_in is %p', (value) => {
    expect(rules.planTokenSet({ ...response, refresh_expires_in: value }, t0).refreshExpiresAt).toBeNull();
  });

  it.each([
    ['access_token', undefined],
    ['access_token', ''],
    ['refresh_token', undefined],
    ['expires_in', undefined],
    ['expires_in', 0],
    ['expires_in', -5],
    ['expires_in', 'soon'],
  ])('throws 502 when %s is %p, without naming a token', (field, value) => {
    const secret = { ...response, access_token: 'secret-access', refresh_token: 'secret-refresh', [field]: value };
    let error;
    try {
      rules.planTokenSet(secret, t0);
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toMatchObject({ statusCode: 502 });
    expect(error.message).not.toContain('secret-');
  });

  it('throws 502 for an empty answer', () => {
    expect(() => rules.planTokenSet(undefined, t0)).toThrow(expect.objectContaining({ statusCode: 502 }));
  });
});

describe('mergeRefreshExpiry', () => {
  const early = after(DAY);
  const late = after(2 * DAY);

  it('never extends the refresh expiry', () => {
    expect(rules.mergeRefreshExpiry(early, late)).toEqual(early);
  });

  it('takes an earlier new expiry', () => {
    expect(rules.mergeRefreshExpiry(late, early)).toEqual(early);
  });

  it('is null when the new expiry is null', () => {
    expect(rules.mergeRefreshExpiry(early, null)).toBeNull();
  });

  it('stays null when there was no refresh expiry', () => {
    expect(rules.mergeRefreshExpiry(null, late)).toBeNull();
  });
});

describe('canRefresh', () => {
  it('is true while the refresh token has time left', () => {
    expect(rules.canRefresh(connection({ refresh_expires_at: after(MINUTE) }), t0)).toBe(true);
  });

  it.each([
    ['has ended', after(-MINUTE)],
    ['ends now', t0],
    ['is absent', null],
  ])('is false when the refresh token %s', (_label, refreshExpiresAt) => {
    expect(rules.canRefresh(connection({ refresh_expires_at: refreshExpiresAt }), t0)).toBe(false);
  });
});

describe('needsRefresh', () => {
  const due = (extra) => rules.needsRefresh(connection({ access_expires_at: after(59 * MINUTE), ...extra }), t0);

  it('is true at 59 minutes left, at 60, and after expiry', () => {
    expect(due()).toBe(true);
    expect(due({ access_expires_at: after(60 * MINUTE) })).toBe(true);
    expect(due({ access_expires_at: after(-MINUTE) })).toBe(true);
  });

  it('is false at 61 minutes left', () => {
    expect(due({ access_expires_at: after(61 * MINUTE) })).toBe(false);
  });

  it('is false for a connection that needs reconnecting', () => {
    expect(due({ status: 'needs_reconnect' })).toBe(false);
  });

  it('is false when the refresh token has ended', () => {
    expect(due({ refresh_expires_at: after(-MINUTE) })).toBe(false);
  });
});

describe('publicView', () => {
  it('is only "not connected" without a row', () => {
    expect(rules.publicView(null, t0)).toEqual({ connected: false });
    expect(rules.publicView(undefined, t0)).toEqual({ connected: false });
  });

  it('shows the connection without any token', () => {
    const view = rules.publicView(connection({ last_error: 'Daraz request timed out' }), t0);
    expect(view).toEqual({
      connected: true,
      sellerId: '900100',
      sellerName: 'Test Shop #1',
      shortCode: 'BD123',
      status: 'active',
      warehouseUuid: WAREHOUSE,
      stockBuffer: 2,
      accessExpiresAt: after(2 * DAY),
      reconnectBy: after(30 * DAY),
      reconnectSoon: false,
      lastError: 'Daraz request timed out',
    });
    const serialised = JSON.stringify(view);
    expect(serialised).not.toContain('access_token_enc');
    expect(serialised).not.toContain('refresh_token_enc');
    expect(serialised).not.toContain('secret-blob');
  });

  it('warns 7 days before the vendor has to reconnect', () => {
    const soon = (ms) => rules.publicView(connection({ refresh_expires_at: after(ms) }), t0).reconnectSoon;
    expect(soon(6 * DAY)).toBe(true);
    expect(soon(7 * DAY)).toBe(true);
    expect(soon(8 * DAY)).toBe(false);
  });

  it('counts to the end of the access token when there is no refresh token', () => {
    const view = rules.publicView(connection({ refresh_expires_at: null }), t0);
    expect(view.reconnectBy).toEqual(after(2 * DAY));
    expect(view.reconnectSoon).toBe(true);
  });
});

describe('authorizeUrl', () => {
  it('builds the Daraz sign-in address', () => {
    const url = new URL(rules.authorizeUrl({
      authUrl: 'https://api.daraz.com.bd/oauth/authorize',
      redirectUri: 'https://erp.test/business/dashboard/daraz/callback',
      appKey: '123456',
      appSecret: 'app-secret-value',
    }, 'state-value'));

    expect(`${url.origin}${url.pathname}`).toBe('https://api.daraz.com.bd/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      force_auth: 'true',
      redirect_uri: 'https://erp.test/business/dashboard/daraz/callback',
      client_id: '123456',
      state: 'state-value',
    });
    expect(url.toString()).not.toContain('app-secret-value');
  });
});

describe('DarazConnectionModel sign-in states', () => {
  it('stores a state', async () => {
    const expiresAt = after(30 * MINUTE);
    await DarazConnectionModel.createState({
      stateHash: 'hash', tenantUuid: TENANT, businessUuid: BUSINESS, userUuid: USER, termsVersion: 'draft-1', expiresAt,
    });
    const { sql, params } = onlyQuery();
    expect(sql).toMatch(/^INSERT INTO daraz\.oauth_states \(state_hash, tenant_uuid, business_uuid, user_uuid, terms_version, expires_at\)/);
    expect(params).toEqual(['hash', TENANT, BUSINESS, USER, 'draft-1', expiresAt]);
  });

  it('uses a state up in one statement, filtered by hash, tenant and user', async () => {
    const row = { business_uuid: BUSINESS, terms_version: 'draft-1', created_at: t0 };
    answer([row]);
    const result = await DarazConnectionModel.consumeState({
      stateHash: 'hash', tenantUuid: TENANT, userUuid: USER, now: t0,
    });
    expect(result).toEqual(row);
    const { sql, params } = onlyQuery();
    expect(sql).toMatch(/^UPDATE daraz\.oauth_states SET used_at = \$4 WHERE/);
    expect(sql).toContain('state_hash = $1');
    expect(sql).toContain('tenant_uuid = $2');
    expect(sql).toContain('user_uuid = $3');
    expect(sql).toContain('used_at IS NULL AND expires_at > $4');
    expect(sql).toContain('RETURNING business_uuid, terms_version, created_at');
    expect(params).toEqual(['hash', TENANT, USER, t0]);
  });

  it('answers null for a state that cannot be used', async () => {
    await expect(DarazConnectionModel.consumeState({
      stateHash: 'hash', tenantUuid: TENANT, userUuid: USER, now: t0,
    })).resolves.toBeNull();
  });
});

describe('DarazConnectionModel reads', () => {
  it('finds a connection by tenant and business', async () => {
    answer([connection()]);
    await expect(DarazConnectionModel.findByBusiness(scope)).resolves.toEqual(connection());
    const { sql, params } = onlyQuery();
    expect(sql).toContain('FROM daraz.connections');
    expect(sql).toContain('tenant_uuid = $1 AND business_uuid = $2');
    expect(params).toEqual([TENANT, BUSINESS]);
  });

  it('can read inside a transaction', async () => {
    const client = fakeClient([[/FROM daraz\.connections/, [connection()]]]);
    await expect(DarazConnectionModel.findByBusiness(scope, client)).resolves.toEqual(connection());
    expect(pool.query).not.toHaveBeenCalled();
    expect(client.log[0].params).toEqual([TENANT, BUSINESS]);
  });

  it('answers null for a business without a connection', async () => {
    await expect(DarazConnectionModel.findByBusiness(scope)).resolves.toBeNull();
  });

  it('finds a connection by its id', async () => {
    answer([connection()]);
    await expect(DarazConnectionModel.findByUuid(CONNECTION)).resolves.toEqual(connection());
    const { sql, params } = onlyQuery();
    expect(sql).toContain('connection_uuid = $1');
    expect(params).toEqual([CONNECTION]);
    await expect(DarazConnectionModel.findByUuid(CONNECTION)).resolves.toBeNull();
  });

  it('refuses a scope without a business, before any query', async () => {
    const client = fakeClient();
    const partial = { tenantUuid: TENANT };
    const calls = [
      DarazConnectionModel.findByBusiness(partial),
      DarazConnectionModel.primaryWarehouse(client, partial),
      DarazConnectionModel.warehouseBelongs(partial, WAREHOUSE),
      DarazConnectionModel.listWarehouses(partial),
      DarazConnectionModel.updateSettings(partial, { warehouseUuid: WAREHOUSE, stockBuffer: 1 }),
      DarazConnectionModel.remove(client, partial),
    ];
    for (const call of calls) await expect(call).rejects.toThrow('scope required');
    expect(pool.query).not.toHaveBeenCalled();
    expect(client.log).toEqual([]);
  });

  it('lists active connections whose access token ends by the given time', async () => {
    const due = [{ connection_uuid: CONNECTION, business_uuid: BUSINESS }];
    answer(due);
    const before = after(HOUR);
    await expect(DarazConnectionModel.listDueForRefresh(before)).resolves.toEqual(due);
    const { sql, params } = onlyQuery();
    expect(sql).toMatch(/^SELECT connection_uuid, business_uuid FROM daraz\.connections/);
    expect(sql).toContain("status = 'active' AND access_expires_at <= $1");
    expect(params).toEqual([before]);
  });
});

describe('DarazConnectionModel warehouses', () => {
  it('lists the active warehouses of the business, primary first', async () => {
    const rows = [{ warehouse_uuid: WAREHOUSE, name: 'Main #1' }];
    answer(rows);
    await expect(DarazConnectionModel.listWarehouses(scope)).resolves.toEqual(rows);
    const { sql, params } = onlyQuery();
    expect(sql).toMatch(/^SELECT warehouse_uuid, name FROM inventory\.warehouses/);
    expect(sql).toContain('tenant_uuid = $1 AND business_uuid = $2 AND is_active = true');
    expect(sql).toContain('ORDER BY is_primary DESC, name');
    expect(params).toEqual([TENANT, BUSINESS]);
  });

  it('lists nothing for a business without an active warehouse', async () => {
    await expect(DarazConnectionModel.listWarehouses(scope)).resolves.toEqual([]);
  });

  it('picks the primary active warehouse of the business', async () => {
    const client = fakeClient([[/FROM inventory\.warehouses/, [{ warehouse_uuid: WAREHOUSE }]]]);
    await expect(DarazConnectionModel.primaryWarehouse(client, scope)).resolves.toBe(WAREHOUSE);
    const [{ sql, params }] = client.log;
    expect(sql).toContain('tenant_uuid = $1 AND business_uuid = $2 AND is_active = true');
    expect(sql).toContain('ORDER BY is_primary DESC, created_at ASC LIMIT 1');
    expect(params).toEqual([TENANT, BUSINESS]);
  });

  it('answers null when the business has no warehouse', async () => {
    await expect(DarazConnectionModel.primaryWarehouse(fakeClient(), scope)).resolves.toBeNull();
  });

  it('checks that a warehouse is active and of this tenant and business', async () => {
    answer([{ warehouse_uuid: WAREHOUSE }]);
    await expect(DarazConnectionModel.warehouseBelongs(scope, WAREHOUSE)).resolves.toBe(true);
    const { sql, params } = onlyQuery();
    expect(sql).toContain('FROM inventory.warehouses');
    expect(sql).toContain('tenant_uuid = $1 AND business_uuid = $2 AND warehouse_uuid = $3');
    expect(sql).toContain('AND is_active = true');
    expect(params).toEqual([TENANT, BUSINESS, WAREHOUSE]);
    await expect(DarazConnectionModel.warehouseBelongs(scope, WAREHOUSE)).resolves.toBe(false);
  });

  it.each(['not-a-uuid', '', null, undefined])('answers false for %p without a query', async (value) => {
    await expect(DarazConnectionModel.warehouseBelongs(scope, value)).resolves.toBe(false);
    expect(pool.query).not.toHaveBeenCalled();
  });
});

describe('DarazConnectionModel writes', () => {
  const row = {
    tenant_uuid: TENANT,
    business_uuid: BUSINESS,
    seller_id: '900100',
    seller_name: 'Create & Delete #1',
    short_code: 'BD123',
    access_token_enc: 'v1.a',
    refresh_token_enc: 'v1.r',
    access_expires_at: after(DAY),
    refresh_expires_at: after(30 * DAY),
    warehouse_uuid: WAREHOUSE,
    terms_version: 'draft-1',
    terms_accepted_by: USER,
    terms_accepted_at: t0,
    connected_by_uuid: USER,
  };

  it('saves a connection and returns the saved row', async () => {
    const client = fakeClient([[/INSERT INTO daraz\.connections/, [connection()]]]);
    await expect(DarazConnectionModel.save(client, row)).resolves.toEqual(connection());
    const [{ sql, params }] = client.log;
    const columns = /INSERT INTO daraz\.connections \(([^)]*)\)/.exec(sql)[1].split(',').map((c) => c.trim());
    expect(Object.fromEntries(columns.map((name, i) => [name, params[i]]))).toEqual(row);
    expect(sql).toContain('ON CONFLICT (business_uuid) DO UPDATE SET');
    expect(sql).toContain('RETURNING *');
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('on reconnect replaces the tokens, clears the error and keeps warehouse and buffer', async () => {
    const client = fakeClient();
    await DarazConnectionModel.save(client, row);
    const update = client.log[0].sql.split('DO UPDATE SET')[1];
    for (const column of [
      'seller_id', 'seller_name', 'short_code', 'access_token_enc', 'refresh_token_enc', 'access_expires_at',
      'refresh_expires_at', 'terms_version', 'terms_accepted_by', 'terms_accepted_at', 'connected_by_uuid',
    ]) {
      expect(update).toContain(`${column} = EXCLUDED.${column}`);
    }
    expect(update).toContain("status = 'active'");
    expect(update).toContain('last_error = NULL');
    expect(update).toContain('updated_at = now()');
    expect(update).not.toContain('warehouse_uuid');
    expect(update).not.toContain('stock_buffer');
  });

  it('passes a seller already used elsewhere to the caller unchanged', async () => {
    const violation = Object.assign(new Error('duplicate key value'), {
      code: '23505', constraint: 'ux_daraz_connections_seller',
    });
    const client = fakeClient([[/INSERT INTO daraz\.connections/, violation]]);
    await expect(DarazConnectionModel.save(client, row)).rejects.toBe(violation);
  });

  it('locks a connection for refresh, skipping a locked one', async () => {
    const client = fakeClient([[/FOR UPDATE SKIP LOCKED/, [connection()]]]);
    await expect(DarazConnectionModel.lockForRefresh(client, CONNECTION)).resolves.toEqual(connection());
    const [{ sql, params }] = client.log;
    expect(sql).toContain('FROM daraz.connections WHERE connection_uuid = $1 FOR UPDATE SKIP LOCKED');
    expect(params).toEqual([CONNECTION]);
    await expect(DarazConnectionModel.lockForRefresh(fakeClient(), CONNECTION)).resolves.toBeNull();
  });

  it('saves refreshed tokens and marks the connection active', async () => {
    const client = fakeClient();
    await DarazConnectionModel.saveTokens(client, CONNECTION, {
      accessTokenEnc: 'v1.a2', refreshTokenEnc: 'v1.r2', accessExpiresAt: after(DAY), refreshExpiresAt: null,
    });
    const [{ sql, params }] = client.log;
    expect(sql).toMatch(/^UPDATE daraz\.connections SET/);
    expect(sql).toContain('access_token_enc = $2');
    expect(sql).toContain('refresh_token_enc = $3');
    expect(sql).toContain('access_expires_at = $4');
    expect(sql).toContain('refresh_expires_at = $5');
    expect(sql).toContain("status = 'active'");
    expect(sql).toContain('last_error = NULL');
    expect(sql).toContain('WHERE connection_uuid = $1');
    expect(params).toEqual([CONNECTION, 'v1.a2', 'v1.r2', after(DAY), null]);
  });

  it.each(['active', 'needs_reconnect'])('records a refresh error with status %s', async (status) => {
    const client = fakeClient();
    await DarazConnectionModel.recordRefreshError(client, CONNECTION, 'Update token failed #1', status);
    const [{ sql, params }] = client.log;
    expect(sql).toMatch(/^UPDATE daraz\.connections SET last_error = \$2, status = \$3/);
    expect(sql).toContain('WHERE connection_uuid = $1');
    expect(params).toEqual([CONNECTION, 'Update token failed #1', status]);
  });

  it('updates the settings of this tenant and business', async () => {
    answer([connection({ stock_buffer: 5 })]);
    await expect(DarazConnectionModel.updateSettings(scope, { warehouseUuid: WAREHOUSE, stockBuffer: 5 }))
      .resolves.toEqual(connection({ stock_buffer: 5 }));
    const { sql, params } = onlyQuery();
    expect(sql).toMatch(/^UPDATE daraz\.connections SET warehouse_uuid = \$3, stock_buffer = \$4/);
    expect(sql).toContain('WHERE tenant_uuid = $1 AND business_uuid = $2');
    expect(params).toEqual([TENANT, BUSINESS, WAREHOUSE, 5]);
    await expect(DarazConnectionModel.updateSettings(scope, { warehouseUuid: WAREHOUSE, stockBuffer: 5 }))
      .resolves.toBeNull();
  });

  it('removes the connection, its sign-in states and its jobs, by tenant and business', async () => {
    const client = fakeClient([[/DELETE FROM daraz\.connections/, [connection()]]]);
    await expect(DarazConnectionModel.remove(client, scope)).resolves.toEqual(connection());

    expect(client.log).toHaveLength(3);
    for (const table of ['connections', 'oauth_states', 'jobs']) {
      const found = client.find(new RegExp(`^DELETE FROM daraz\\.${table} `));
      expect(found).toHaveLength(1);
      expect(found[0].sql).toContain('tenant_uuid = $1');
      expect(found[0].sql).toContain('business_uuid = $2');
      expect(found[0].params).toEqual([TENANT, BUSINESS]);
    }
    // The connection goes first: its row lock waits for a refresh that is still running.
    expect(client.log[0].sql).toMatch(/^DELETE FROM daraz\.connections /);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('answers null when there was no connection to remove', async () => {
    await expect(DarazConnectionModel.remove(fakeClient(), scope)).resolves.toBeNull();
  });
});

describe('DarazApiLogModel.record', () => {
  const entry = {
    businessUuid: BUSINESS,
    path: '/product/create',
    httpStatus: 200,
    code: '5',
    errorType: 'ISV',
    requestId: 'req-1',
    durationMs: 120,
    message: 'Create product failed #1',
  };

  it('stores a call, including words and signs that SafeQuery would refuse', async () => {
    // Taken off the class on purpose: the client receives it as its logCall function.
    const { record } = DarazApiLogModel;
    await expect(record(entry)).resolves.toBeUndefined();
    const { sql, params } = onlyQuery();
    expect(sql).toMatch(/^INSERT INTO daraz\.api_log \(business_uuid, path, http_status, code, error_type, request_id, duration_ms, message\)/);
    expect(params).toEqual([BUSINESS, '/product/create', 200, '5', 'ISV', 'req-1', 120, 'Create product failed #1']);
  });

  it('cuts long values to the column sizes so the row is not lost', async () => {
    await DarazApiLogModel.record({
      ...entry,
      path: `/${'p'.repeat(200)}`,
      code: 'c'.repeat(200),
      errorType: 't'.repeat(200),
      requestId: 'r'.repeat(200),
      message: 'm'.repeat(5000),
    });
    const { params } = onlyQuery();
    expect([1, 3, 4, 5, 7].map((i) => params[i].length)).toEqual([120, 80, 20, 80, 1000]);
  });

  it('stores missing values as null', async () => {
    await DarazApiLogModel.record({ path: '/seller/get' });
    expect(onlyQuery().params).toEqual([null, '/seller/get', null, null, null, null, null, null]);
  });
});

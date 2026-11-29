jest.mock('../src/config/database', () => require('./helpers/noDb'));

const crypto = require('crypto');
const request = require('supertest');
const createApp = require('../src/app');
const darazController = require('../src/controllers/darazController');
const { buildDarazService } = require('../src/daraz/buildService');
const { decryptToken } = require('../src/daraz/tokenCipher');
const DarazConnectionModel = require('../src/models/DarazConnectionModel');
const DarazApiLogModel = require('../src/models/DarazApiLogModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const MemberModel = require('../src/models/MemberModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const SafeQuery = require('../src/utils/safeQuery');
const auditLog = require('../src/utils/auditLog');
const {
  bearer, TENANT_A, TENANT_B, USER_A, USER_B, ADMIN_ID,
} = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const WAREHOUSE = 'c1111111-1111-4111-8111-111111111111';
const CONNECTION = 'd1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };
const BANGLA = /[ঀ-৿]/;

const APP_KEY = 'test-app-key-501';
const APP_SECRET = 'test-app-secret-value';
const TOKEN_KEY = crypto.randomBytes(32).toString('base64');
const REDIRECT_URI = 'https://erp.example.test/daraz/callback';
const ACCESS_TOKEN = 'access-token-plain-value';
const REFRESH_TOKEN = 'refresh-token-plain-value';

const ROUTES = [
  ['get', '/api/v1/daraz/status', undefined],
  ['post', '/api/v1/daraz/connect/start', { terms_version: 'draft-1' }],
  ['post', '/api/v1/daraz/connect/complete', { code: 'auth-code', state: 'state-value' }],
  ['patch', '/api/v1/daraz/settings', { warehouse_uuid: WAREHOUSE, stock_buffer: 2 }],
  ['delete', '/api/v1/daraz/connection', undefined],
];
// Status and disconnect need no plan and work whatever the setup is: a vendor can always see and end a connection.
const [STATUS, ...REST] = ROUTES;
const DISCONNECT = REST.pop();
const GATED_ROUTES = REST;
const OPEN_ROUTES = [STATUS, DISCONNECT];

const app = createApp();
const owner = bearer(USER_A, 'grameen_bazaar_vendor');

const darazEnvNames = () => Object.keys(process.env).filter((name) => name.startsWith('DARAZ_'));
const originalEnv = Object.fromEntries(darazEnvNames().map((name) => [name, process.env[name]]));
const clearDarazEnv = () => darazEnvNames().forEach((name) => delete process.env[name]);

function enableDaraz(overrides = {}) {
  Object.assign(process.env, {
    DARAZ_ENABLED: 'true',
    DARAZ_APP_KEY: APP_KEY,
    DARAZ_APP_SECRET: APP_SECRET,
    DARAZ_REDIRECT_URI: REDIRECT_URI,
    DARAZ_TOKEN_KEY: TOKEN_KEY,
    ...overrides,
  });
}

function mockAccess({ features = ['daraz'] } = {}) {
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
  jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'dokandar', features, limits: {} });
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
}

/** Every model call the five routes could make, so a test can prove none was made. */
function spyOnModel() {
  return [
    'createState', 'consumeState', 'findByBusiness', 'primaryWarehouse', 'warehouseBelongs', 'save',
    'updateSettings', 'remove', 'listWarehouses',
  ].map((name) => jest.spyOn(DarazConnectionModel, name).mockResolvedValue(null));
}

function mockTransaction() {
  const db = { query: jest.fn().mockResolvedValue({ rows: [] }) };
  jest.spyOn(SafeQuery, 'transaction').mockImplementation((work) => work(db));
  return db;
}

const connectionRow = (extra = {}) => ({
  connection_uuid: CONNECTION,
  tenant_uuid: TENANT_A,
  business_uuid: BIZ_A,
  seller_id: '100200',
  seller_name: 'Test Daraz Shop',
  short_code: 'BD100',
  access_token_enc: 'v1.stored-access',
  refresh_token_enc: 'v1.stored-refresh',
  access_expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  refresh_expires_at: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
  status: 'active',
  warehouse_uuid: WAREHOUSE,
  stock_buffer: 2,
  last_error: null,
  ...extra,
});

const darazAnswer = (body, status = 200) => ({ status, text: async () => JSON.stringify(body) });

function call([method, path, body], headers = owner) {
  const pending = request(app)[method](path).set(headers || {});
  return body ? pending.send(body) : pending;
}

beforeEach(() => {
  clearDarazEnv();
  darazController.resetService();
  // No test may reach Daraz.
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Network access is disabled in this test'));
});

afterEach(() => jest.restoreAllMocks());

afterAll(() => {
  clearDarazEnv();
  Object.assign(process.env, originalEnv);
});

describe('Daraz routes: who may call them', () => {
  beforeEach(() => enableDaraz());

  it.each(ROUTES)('%s %s answers 401 without a token', async (...route) => {
    const res = await call(route, null);
    expect(res.status).toBe(401);
  });

  it.each(GATED_ROUTES)('%s %s answers 403 PLAN_FEATURE_REQUIRED on a plan without daraz', async (...route) => {
    mockAccess({ features: ['marketplace', 'sales'] });
    const model = spyOnModel();
    const res = await call(route);
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ success: false, code: 'PLAN_FEATURE_REQUIRED', feature: 'daraz' });
    model.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });

  it.each(ROUTES)('%s %s answers 403 to a staff member', async (...route) => {
    mockAccess();
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({
      tenant_uuid: TENANT_A, role: 'manager', business_uuid: null,
    });
    const model = spyOnModel();
    const res = await call(route, bearer(USER_B, 'grameen_business_staff'));
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBeUndefined();
    model.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });

  it.each(OPEN_ROUTES)('%s %s answers 403 to a staff member also on a plan without daraz', async (...route) => {
    mockAccess({ features: ['marketplace'] });
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({
      tenant_uuid: TENANT_A, role: 'manager', business_uuid: null,
    });
    const model = spyOnModel();
    const res = await call(route, bearer(USER_B, 'grameen_business_staff'));
    expect(res.status).toBe(403);
    model.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });

  it.each(ROUTES)('%s %s answers 403 to a read-only support user', async (...route) => {
    mockAccess();
    const model = spyOnModel();
    const res = await call(route, bearer(USER_B, 'grameen_bazaar_support'));
    expect(res.status).toBe(403);
    model.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });
});

/** The stored connection and warehouse that status and disconnect work on. */
function mockStoredConnection() {
  const find = jest.spyOn(DarazConnectionModel, 'findByBusiness').mockResolvedValue(connectionRow());
  jest.spyOn(DarazConnectionModel, 'listWarehouses').mockResolvedValue([{ warehouse_uuid: WAREHOUSE, name: 'Main' }]);
  const db = mockTransaction();
  const remove = jest.spyOn(DarazConnectionModel, 'remove').mockResolvedValue(connectionRow());
  jest.spyOn(auditLog, 'record').mockResolvedValue();
  return { find, db, remove };
}

const STATUS_DATA = {
  termsVersion: 'draft-1',
  connection: expect.objectContaining({ connected: true, sellerId: '100200' }),
  warehouses: [{ warehouseUuid: WAREHOUSE, name: 'Main' }],
};

const WITHOUT_DARAZ = [
  ['a plan without daraz', { code: 'vendor_free', features: ['marketplace'], limits: {} }],
  ['a lapsed paid plan', {
    code: 'dokandar',
    features: ['marketplace', 'daraz'],
    limits: {},
    subscription_amount: 499,
    subscription_status: 'expired',
    subscription_end_date: '2000-01-01',
  }],
];

describe('Daraz routes: status and disconnect without the plan', () => {
  beforeEach(() => {
    enableDaraz();
    mockAccess();
  });

  it.each(WITHOUT_DARAZ)('GET /status shows the connection as not allowed on %s', async (_name, plan) => {
    PlanModel.getForTenant.mockResolvedValue(plan);
    const { find } = mockStoredConnection();
    const res = await call(STATUS);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ ...STATUS_DATA, enabled: true, allowed: false });
    expect(find).toHaveBeenCalledWith(SCOPE_A);
    expect(res.text).not.toMatch(/stored-access|stored-refresh/);
  });

  it.each(WITHOUT_DARAZ)('DELETE /connection disconnects on %s', async (_name, plan) => {
    PlanModel.getForTenant.mockResolvedValue(plan);
    const { db, remove } = mockStoredConnection();
    const res = await call(DISCONNECT);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { disconnected: true } });
    expect(remove).toHaveBeenCalledWith(db, SCOPE_A);
  });

  it('GET /status says a plan with daraz is allowed', async () => {
    mockStoredConnection();
    const res = await call(STATUS);
    expect(res.body.data).toEqual({ ...STATUS_DATA, enabled: true, allowed: true });
  });

  it('GET /status says a platform admin is allowed, whatever the plan', async () => {
    PlanModel.getForTenant.mockResolvedValue(WITHOUT_DARAZ[0][1]);
    mockStoredConnection();
    const res = await call(STATUS, bearer(ADMIN_ID, 'admin'));
    expect(res.status).toBe(200);
    expect(res.body.data.allowed).toBe(true);
    expect(PlanModel.getForTenant).not.toHaveBeenCalled();
  });

  it.each(OPEN_ROUTES)('%s %s never takes the tenant of an owner from the request', async (method, path) => {
    PlanModel.getForTenant.mockResolvedValue(WITHOUT_DARAZ[0][1]);
    const { find, db, remove } = mockStoredConnection();
    const res = await call([method, `${path}?tenant_uuid=${TENANT_B}`, { tenant_uuid: TENANT_B }]);
    expect(res.status).toBe(200);
    if (method === 'get') expect(find).toHaveBeenCalledWith(SCOPE_A);
    else expect(remove).toHaveBeenCalledWith(db, SCOPE_A);
    PlanModel.getForTenant.mock.calls.forEach(([tenant]) => expect(tenant).toBe(TENANT_A));
  });
});

describe('Daraz routes: before migration 039', () => {
  beforeEach(() => {
    mockAccess();
    jest.spyOn(DarazConnectionModel, 'listWarehouses').mockResolvedValue([]);
  });

  it.each([
    ['switched off', false],
    ['switched on', true],
  ])('status answers not connected while %s', async (_name, enabled) => {
    if (enabled) enableDaraz();
    jest.spyOn(DarazConnectionModel, 'findByBusiness').mockRejectedValue(
      Object.assign(new Error('relation "daraz.connections" does not exist'), { code: '42P01' }),
    );
    const res = await call(STATUS);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ enabled, allowed: true, connection: { connected: false } });
  });

  it('status still answers 500 for another database error while switched off', async () => {
    jest.spyOn(DarazConnectionModel, 'findByBusiness')
      .mockRejectedValue(Object.assign(new Error('permission denied'), { code: '42501' }));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await call(STATUS);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: expect.stringMatching(BANGLA) });
  });
});

describe('Daraz routes: switched off', () => {
  beforeEach(() => mockAccess());

  it.each([[undefined], ['false'], ['TRUE']])(
    'status answers enabled false with the connection when DARAZ_ENABLED is %s',
    async (value) => {
      if (value !== undefined) process.env.DARAZ_ENABLED = value;
      mockStoredConnection();
      const res = await call(STATUS);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true, data: { ...STATUS_DATA, enabled: false, allowed: true } });
      expect(global.fetch).not.toHaveBeenCalled();
    },
  );

  it('DELETE /connection disconnects with no Daraz setting at all', async () => {
    const { db, remove } = mockStoredConnection();
    const res = await call(DISCONNECT);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { disconnected: true } });
    expect(remove).toHaveBeenCalledWith(db, SCOPE_A);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each(GATED_ROUTES)('%s %s answers 503 DARAZ_DISABLED and logs it', async (...route) => {
    const model = spyOnModel();
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await call(route);
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ success: false, code: 'DARAZ_DISABLED' });
    expect(res.body.message).toMatch(BANGLA);
    expect(logged.mock.calls).toEqual([['[daraz]', 'DARAZ_DISABLED', res.body.message]]);
    model.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });
});

describe('Daraz routes: switched on with incomplete settings', () => {
  const badKey = 'not-a-valid-token-key';

  beforeEach(() => {
    mockAccess();
    enableDaraz({ DARAZ_TOKEN_KEY: badKey });
  });

  it.each(GATED_ROUTES)('%s %s answers 503 DARAZ_NOT_CONFIGURED and names no secret', async (...route) => {
    const model = spyOnModel();
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await call(route);
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ success: false, code: 'DARAZ_NOT_CONFIGURED', message: expect.stringMatching(BANGLA) });
    expect(logged.mock.calls).toEqual([['[daraz]', 'DARAZ_NOT_CONFIGURED', res.body.message]]);
    [APP_KEY, APP_SECRET, badKey, REDIRECT_URI].forEach((value) => {
      expect(res.text).not.toContain(value);
      expect(JSON.stringify(logged.mock.calls)).not.toContain(value);
    });
    model.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });

  it('status answers enabled false with the connection', async () => {
    mockStoredConnection();
    const res = await call(STATUS);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ ...STATUS_DATA, enabled: false, allowed: true });
    [APP_KEY, APP_SECRET, badKey, REDIRECT_URI].forEach((value) => expect(res.text).not.toContain(value));
  });

  it('DELETE /connection disconnects', async () => {
    const { db, remove } = mockStoredConnection();
    const res = await call(DISCONNECT);
    expect(res.status).toBe(200);
    expect(remove).toHaveBeenCalledWith(db, SCOPE_A);
  });
});

describe('Daraz routes: switched on', () => {
  beforeEach(() => {
    enableDaraz();
    mockAccess();
  });

  it('GET /status returns the connection of the active business without tokens', async () => {
    const find = jest.spyOn(DarazConnectionModel, 'findByBusiness').mockResolvedValue(connectionRow());
    const warehouses = jest.spyOn(DarazConnectionModel, 'listWarehouses')
      .mockResolvedValue([{ warehouse_uuid: WAREHOUSE, name: 'Main' }]);
    const res = await call(ROUTES[0]);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      enabled: true,
      termsVersion: 'draft-1',
      connection: { connected: true, sellerId: '100200', stockBuffer: 2 },
    });
    expect(res.body.data.warehouses).toEqual([{ warehouseUuid: WAREHOUSE, name: 'Main' }]);
    expect(find).toHaveBeenCalledWith(SCOPE_A);
    expect(warehouses).toHaveBeenCalledWith(SCOPE_A);
    expect(res.text).not.toMatch(/stored-access|stored-refresh|token/i);
  });

  it('POST /connect/start stores a state for the session user and returns the sign-in address', async () => {
    const create = jest.spyOn(DarazConnectionModel, 'createState').mockResolvedValue();
    const res = await call(ROUTES[1]);
    expect(res.status).toBe(200);
    const url = new URL(res.body.data.authorizeUrl);
    expect(`${url.origin}${url.pathname}`).toBe('https://api.daraz.com.bd/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe(APP_KEY);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      tenantUuid: TENANT_A, businessUuid: BIZ_A, userUuid: USER_A, termsVersion: 'draft-1',
    }));
    expect(res.text).not.toContain(APP_SECRET);
  });

  it('POST /connect/start returns the service error when the terms are not accepted', async () => {
    const create = jest.spyOn(DarazConnectionModel, 'createState').mockResolvedValue();
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await call(['post', '/api/v1/daraz/connect/start', {}]);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, code: 'DARAZ_TERMS_REQUIRED', message: expect.stringMatching(BANGLA) });
    expect(create).not.toHaveBeenCalled();
    expect(logged).not.toHaveBeenCalled();
  });

  it.each([
    ['code', { state: 'state-value' }],
    ['state', { code: 'auth-code' }],
  ])('POST /connect/complete answers 400 without %s', async (_name, body) => {
    const consume = jest.spyOn(DarazConnectionModel, 'consumeState').mockResolvedValue(null);
    const res = await call(['post', '/api/v1/daraz/connect/complete', body]);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, code: 'DARAZ_STATE_INVALID' });
    expect(consume).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  const FORGED = {
    code: 'auth-code',
    state: 'state-value',
    tenant_uuid: TENANT_B,
    tenantUuid: TENANT_B,
    user_uuid: USER_B,
    userId: USER_B,
    userUuid: USER_B,
  };

  it.each([
    ['an owner', USER_A, 'grameen_bazaar_vendor'],
    ['a platform admin', ADMIN_ID, 'admin'],
  ])('POST /connect/complete takes tenant and user of %s from the session, never the body', async (_who, id, role) => {
    const consume = jest.spyOn(DarazConnectionModel, 'consumeState').mockResolvedValue(null);
    const res = await call(['post', '/api/v1/daraz/connect/complete', FORGED], bearer(id, role));
    expect(res.status).toBe(400);
    expect(consume).toHaveBeenCalledWith(expect.objectContaining({ tenantUuid: TENANT_A, userUuid: id }));
  });

  it('POST /connect/complete connects the seller, logs the Daraz calls and returns no token', async () => {
    jest.spyOn(DarazConnectionModel, 'consumeState').mockResolvedValue({
      business_uuid: BIZ_A, terms_version: 'draft-1', created_at: new Date(),
    });
    jest.spyOn(DarazConnectionModel, 'findByBusiness').mockResolvedValue(null);
    jest.spyOn(DarazConnectionModel, 'primaryWarehouse').mockResolvedValue(WAREHOUSE);
    const save = jest.spyOn(DarazConnectionModel, 'save').mockImplementation(async (_db, row) => connectionRow({
      access_token_enc: row.access_token_enc, refresh_token_enc: row.refresh_token_enc,
    }));
    const audit = jest.spyOn(auditLog, 'record').mockResolvedValue();
    const log = jest.spyOn(DarazApiLogModel, 'record').mockResolvedValue();
    const db = mockTransaction();
    global.fetch
      .mockResolvedValueOnce(darazAnswer({
        code: '0',
        access_token: ACCESS_TOKEN,
        refresh_token: REFRESH_TOKEN,
        expires_in: 604800,
        refresh_expires_in: 2592000,
      }))
      .mockResolvedValueOnce(darazAnswer({
        code: '0', data: { seller_id: 100200, name: 'Test Daraz Shop', short_code: 'BD100' },
      }));

    const res = await call(ROUTES[2]);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ connected: true, sellerId: '100200', businessUuid: BIZ_A });
    expect(save).toHaveBeenCalledWith(db, expect.objectContaining({
      tenant_uuid: TENANT_A, business_uuid: BIZ_A, connected_by_uuid: USER_A,
    }));
    const stored = save.mock.calls[0][1].access_token_enc;
    expect(decryptToken(stored, Buffer.from(TOKEN_KEY, 'base64'))).toBe(ACCESS_TOKEN);
    expect(audit).toHaveBeenCalledWith(db, expect.objectContaining({ action: 'daraz.connect', actorUuid: USER_A }));
    expect(log.mock.calls.map(([entry]) => entry.path)).toEqual(['/auth/token/create', '/seller/get']);
    [ACCESS_TOKEN, REFRESH_TOKEN, APP_SECRET, stored].forEach((value) => expect(res.text).not.toContain(value));
  });

  it('answers 502 DARAZ_API_ERROR with a Bangla message followed by the message from Daraz', async () => {
    jest.spyOn(DarazConnectionModel, 'consumeState').mockResolvedValue({
      business_uuid: BIZ_A, terms_version: 'draft-1', created_at: new Date(),
    });
    jest.spyOn(DarazApiLogModel, 'record').mockResolvedValue();
    global.fetch.mockResolvedValue(darazAnswer({
      code: 'InvalidCode', type: 'ISV', message: 'Invalid authorization code auth-code',
    }));

    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await call(ROUTES[2]);
    expect(res.status).toBe(502);
    expect(logged.mock.calls).toEqual([['[daraz]', 'DARAZ_API_ERROR', 'Invalid authorization code [redacted]']]);
    expect(res.body).toEqual({ success: false, code: 'DARAZ_API_ERROR', message: expect.any(String) });
    expect(res.body.message).toMatch(BANGLA);
    expect(res.body.message.endsWith('Invalid authorization code [redacted]')).toBe(true);
    expect(res.text).not.toContain(APP_SECRET);
  });

  it('logs a DARAZ_ error of the service that has a status of 500 or above', async () => {
    jest.spyOn(DarazConnectionModel, 'consumeState').mockResolvedValue({
      business_uuid: BIZ_A, terms_version: 'draft-1', created_at: new Date(),
    });
    jest.spyOn(DarazApiLogModel, 'record').mockResolvedValue();
    global.fetch.mockResolvedValue(darazAnswer({ code: '0' }));
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await call(ROUTES[2]);
    expect(res.status).toBe(502);
    expect(logged.mock.calls).toEqual([['[daraz]', 'DARAZ_API_ERROR', res.body.message]]);
  });

  it('PATCH /settings saves the warehouse and stock buffer of the active business', async () => {
    jest.spyOn(DarazConnectionModel, 'warehouseBelongs').mockResolvedValue(true);
    const update = jest.spyOn(DarazConnectionModel, 'updateSettings').mockResolvedValue(connectionRow());
    const res = await call(ROUTES[3]);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ connected: true, warehouseUuid: WAREHOUSE, stockBuffer: 2 });
    expect(update).toHaveBeenCalledWith(SCOPE_A, { warehouseUuid: WAREHOUSE, stockBuffer: 2 });
    expect(res.text).not.toMatch(/stored-access|stored-refresh/);
  });

  it.each([
    ['a stock buffer sent as text', { warehouse_uuid: WAREHOUSE, stock_buffer: '2' }],
    ['no stock buffer', { warehouse_uuid: WAREHOUSE }],
    ['no warehouse', { stock_buffer: 2 }],
  ])('PATCH /settings returns the service error for %s', async (_name, body) => {
    jest.spyOn(DarazConnectionModel, 'warehouseBelongs').mockResolvedValue(false);
    const update = jest.spyOn(DarazConnectionModel, 'updateSettings').mockResolvedValue(connectionRow());
    const res = await call(['patch', '/api/v1/daraz/settings', body]);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, code: 'DARAZ_BAD_SETTINGS', message: expect.stringMatching(BANGLA) });
    expect(update).not.toHaveBeenCalled();
  });

  it('DELETE /connection disconnects the active business', async () => {
    const db = mockTransaction();
    const remove = jest.spyOn(DarazConnectionModel, 'remove').mockResolvedValue(connectionRow());
    const audit = jest.spyOn(auditLog, 'record').mockResolvedValue();
    const res = await call(ROUTES[4]);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { disconnected: true } });
    expect(remove).toHaveBeenCalledWith(db, SCOPE_A);
    expect(audit).toHaveBeenCalledWith(db, expect.objectContaining({ action: 'daraz.disconnect', actorUuid: USER_A }));
  });

  it('DELETE /connection returns the status and code of a service error', async () => {
    mockTransaction();
    jest.spyOn(DarazConnectionModel, 'remove').mockResolvedValue(null);
    const res = await call(ROUTES[4]);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, code: 'DARAZ_NOT_CONNECTED', message: expect.stringMatching(BANGLA) });
  });

  it.each(ROUTES)('%s %s keeps the status and message of a tenant context error', async (...route) => {
    const error = Object.assign(new Error('এই ব্যবসায় আপনার প্রবেশাধিকার নেই'), { statusCode: 403 });
    BusinessScope.resolveBusiness.mockRejectedValue(error);
    // complete needs no business: its tenant lookup fails instead, after the plan gate's own lookup.
    if (route[1].endsWith('/complete')) {
      jest.spyOn(TenantContext, 'resolve').mockResolvedValueOnce({ tenantUuid: TENANT_A }).mockRejectedValue(error);
    }
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await call(route);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ success: false, message: error.message });
    // Answered by the controller, not by the plan gate (which logs) and not as an unexpected error.
    expect(logged).not.toHaveBeenCalled();
  });

  it.each([
    ['a database error', new Error('connect ECONNREFUSED db.internal:5432')],
    ['an internal error with a status', Object.assign(new Error('scope required'), { statusCode: 500 })],
  ])('answers 500 with a general message for %s', async (_name, error) => {
    jest.spyOn(DarazConnectionModel, 'findByBusiness').mockRejectedValue(error);
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await call(ROUTES[0]);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: expect.stringMatching(BANGLA) });
    expect(res.text).not.toContain(error.message);
    expect(logged).toHaveBeenCalledWith('[daraz]', error.message);
  });
});

describe('buildDarazService', () => {
  it('reads the given environment and returns the config with a service', () => {
    const { config, service } = buildDarazService({
      env: {
        DARAZ_ENABLED: 'true',
        DARAZ_APP_KEY: APP_KEY,
        DARAZ_APP_SECRET: APP_SECRET,
        DARAZ_REDIRECT_URI: REDIRECT_URI,
        DARAZ_TOKEN_KEY: TOKEN_KEY,
      },
    });
    expect(config.ready).toBe(true);
    expect(typeof service.refreshConnection).toBe('function');
  });

  it('hands the given job queue to the service', async () => {
    jest.spyOn(DarazConnectionModel, 'listDueForRefresh').mockResolvedValue([
      { connection_uuid: CONNECTION, business_uuid: BIZ_A },
    ]);
    const jobs = { enqueue: jest.fn().mockResolvedValue(true) };
    const { service } = buildDarazService({ env: {}, jobs });
    await expect(service.enqueueDueRefreshes()).resolves.toBe(1);
    expect(jobs.enqueue).toHaveBeenCalledWith(expect.objectContaining({ kind: 'daraz.refresh_token' }));
  });
});

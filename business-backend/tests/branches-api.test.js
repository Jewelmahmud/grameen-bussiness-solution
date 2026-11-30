/**
 * Phase 1 Task 9: branches of the active business (business.branches, migration 009).
 * Every business has a main branch; more can be added, renamed and switched off, never the main one.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const BranchModel = require('../src/models/BranchModel');
const PlanModel = require('../src/models/PlanModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const BIZ_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const SB = { tenantUuid: T, businessUuid: BIZ_B };
const BR = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MAIN = { branch_uuid: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'প্রধান শাখা', code: 'MAIN', is_main: true, is_active: true };

beforeEach(() => {
  pool.connect.mockReset();
  pool.query.mockReset();
  pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
});

describe('BranchModel', () => {
  it('refuses a call without a business', async () => {
    await expect(BranchModel.list(T)).rejects.toMatchObject({ statusCode: 500, message: 'scope required' });
    await expect(BranchModel.create({ tenantUuid: T }, { name: 'x' })).rejects.toMatchObject({ message: 'scope required' });
    await expect(BranchModel.update(T, BR, { name: 'x' })).rejects.toMatchObject({ message: 'scope required' });
  });

  it('lists the branches of this business, main first', async () => {
    pool.query.mockResolvedValue({ rows: [MAIN], rowCount: 1 });
    expect(await BranchModel.list(SB)).toEqual([MAIN]);
    const [sql, params] = pool.query.mock.calls[0];
    expect(String(sql)).toMatch(/tenant_uuid = \$1 AND business_uuid = \$2/);
    expect(String(sql)).toMatch(/ORDER BY is_main DESC/);
    expect(params).toEqual([T, BIZ_B]);
  });

  describe('create', () => {
    function db(codes = ['MAIN'], insertError = null) {
      const client = fakeClient([
        [/^SELECT code FROM business\.branches/, codes.map((code) => ({ code }))],
        [/^INSERT INTO business\.branches/, (p) => (insertError || [{ branch_uuid: BR, name: p[2], code: p[3], is_main: false, is_active: true }])],
      ]);
      pool.connect.mockResolvedValue(client);
      return client;
    }

    it('needs a name', async () => {
      db();
      await expect(BranchModel.create(SB, { name: '  ' })).rejects.toMatchObject({ statusCode: 400 });
    });

    it('gives the next free BR-### code of this business under a per-business lock', async () => {
      const client = db(['MAIN', 'BR-001', 'BR-003']);
      const b = await BranchModel.create(SB, { name: 'মিরপুর শাখা' });
      expect(b.code).toBe('BR-002');
      const [lock] = client.find(/pg_advisory_xact_lock/);
      expect(lock.params).toEqual([`business.branches:${T}:${BIZ_B}`]);
      const [codes] = client.find(/^SELECT code FROM business\.branches/);
      expect(codes.params).toEqual([T, BIZ_B]);
    });

    it('stores it under the business, never as the main branch', async () => {
      const client = db();
      await BranchModel.create(SB, { name: 'নতুন', address: 'ঢাকা', phone: '01711111111' });
      const [insert] = client.find(/^INSERT INTO business\.branches/);
      expect(insert.params.slice(0, 2)).toEqual([T, BIZ_B]);
      expect(insert.sql).toMatch(/is_main/);
      expect(insert.sql).toMatch(/false/);
    });

    it('a code the owner chooses is kept (upper case); a duplicate is a 409, not a raw database error', async () => {
      const client = db(['MAIN'], Object.assign(new Error('duplicate key'), { code: '23505' }));
      await expect(BranchModel.create(SB, { name: 'এক', code: 'mir-1' })).rejects.toMatchObject({ statusCode: 409, message: 'এই কোড আগেই আছে' });
      expect(client.find(/^INSERT INTO business\.branches/)[0].params[3]).toBe('MIR-1');
      expect(client.sqls()).toContain('ROLLBACK');
    });
  });

  describe('update', () => {
    it("a branch of another business is 404", async () => {
      pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
      await expect(BranchModel.update(SB, BR, { name: 'x' })).rejects.toMatchObject({ statusCode: 404 });
      const [sql, params] = pool.query.mock.calls.at(-1);
      expect(String(sql)).toMatch(/business_uuid = \$3/);
      expect(params).toEqual(expect.arrayContaining([T, BR, BIZ_B]));
    });

    it('GUARD: the main branch cannot be switched off', async () => {
      pool.query.mockResolvedValueOnce({ rows: [{ ...MAIN, branch_uuid: BR }], rowCount: 1 });
      await expect(BranchModel.update(SB, BR, { is_active: false })).rejects.toMatchObject({ statusCode: 400 });
      expect(pool.query).toHaveBeenCalledTimes(1); // only the lookup, no UPDATE
    });

    it('renames, changes address, phone and switches off a normal branch', async () => {
      pool.query
        .mockResolvedValueOnce({ rows: [{ branch_uuid: BR, is_main: false, is_active: true }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ branch_uuid: BR, name: 'নতুন নাম', is_active: false }], rowCount: 1 });
      const b = await BranchModel.update(SB, BR, { name: 'নতুন নাম', address: 'রাজশাহী', phone: '01811111111', is_active: false, code: 'HACK', is_main: true });
      expect(b.name).toBe('নতুন নাম');
      const [sql] = pool.query.mock.calls[1];
      expect(String(sql)).toMatch(/UPDATE business\.branches SET/);
      expect(String(sql)).not.toMatch(/\bcode\s*=|is_main\s*=/); // code and main flag are not editable
    });

    it('needs something to change and a valid id', async () => {
      await expect(BranchModel.update(SB, 'nope', { name: 'x' })).rejects.toMatchObject({ statusCode: 400 });
      pool.query.mockResolvedValueOnce({ rows: [{ branch_uuid: BR, is_main: false }], rowCount: 1 });
      await expect(BranchModel.update(SB, BR, {})).rejects.toMatchObject({ statusCode: 400 });
    });
  });
});

describe('/api/v1/branches', () => {
  const owner = () => bearer(USER_A, 'grameen_business_tenant');
  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_B);
    jest.spyOn(BranchModel, 'list').mockResolvedValue([MAIN]);
    jest.spyOn(BranchModel, 'create').mockResolvedValue({ branch_uuid: BR, code: 'BR-001' });
    jest.spyOn(BranchModel, 'update').mockResolvedValue({ branch_uuid: BR, name: 'x' });
  });
  afterEach(() => jest.restoreAllMocks());

  it('is not public: anonymous callers get 401', async () => {
    const app = createApp();
    for (const [method, path] of [['get', '/api/v1/branches'], ['post', '/api/v1/branches'], ['patch', `/api/v1/branches/${BR}`]]) {
      // eslint-disable-next-line no-await-in-loop
      expect((await request(app)[method](path).send({})).status).toBe(401);
    }
  });

  it('GET answers { items } for the business of the request', async () => {
    const res = await request(createApp()).get('/api/v1/branches').set(owner()).set('X-Business-Id', BIZ_B);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ items: [MAIN] });
    expect(BusinessScope.resolveBusiness).toHaveBeenCalledWith(TENANT_A, BIZ_B);
    expect(BranchModel.list).toHaveBeenCalledWith(SB);
  });

  it('POST creates (201) with the scope and the body', async () => {
    const res = await request(createApp()).post('/api/v1/branches').set(owner()).set('X-Business-Id', BIZ_B)
      .send({ name: 'মিরপুর', address: 'ঢাকা', phone: '01711111111' });
    expect(res.status).toBe(201);
    expect(BranchModel.create).toHaveBeenCalledWith(SB, expect.objectContaining({ name: 'মিরপুর', address: 'ঢাকা' }));
  });

  it('POST without a name is refused before the model', async () => {
    const res = await request(createApp()).post('/api/v1/branches').set(owner()).send({});
    expect(res.status).toBe(400);
    expect(BranchModel.create).not.toHaveBeenCalled();
  });

  it('PATCH changes a branch of the business', async () => {
    const res = await request(createApp()).patch(`/api/v1/branches/${BR}`).set(owner()).set('X-Business-Id', BIZ_B).send({ is_active: false });
    expect(res.status).toBe(200);
    expect(BranchModel.update).toHaveBeenCalledWith(SB, BR, expect.objectContaining({ is_active: false }));
  });

  it('shows the model refusal (main branch, 409 duplicate code) as the status it carries', async () => {
    BranchModel.update.mockRejectedValue(Object.assign(new Error('প্রধান শাখা বন্ধ করা যাবে না'), { statusCode: 400 }));
    const res = await request(createApp()).patch(`/api/v1/branches/${BR}`).set(owner()).send({ is_active: false });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/প্রধান শাখা/);
  });

  it('a read-only role may list but not create', async () => {
    const support = bearer(USER_A, 'grameen_bazaar_support');
    expect((await request(createApp()).get('/api/v1/branches').set(support)).status).toBe(200);
    expect((await request(createApp()).post('/api/v1/branches').set(support).send({ name: 'x' })).status).toBe(403);
  });
});

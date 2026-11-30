/**
 * Phase 1 Task 8: employees belong to one business of a tenant. Departments stay per tenant;
 * attendance, leave and payroll are out of this slice (Phase 9 audit).
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const HRModel = require('../src/models/HRModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const BIZ_A = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BIZ_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const SB = { tenantUuid: T, businessUuid: BIZ_B };
const EMP = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const sqls = () => pool.query.mock.calls.map(([sql, params]) => ({ sql: String(sql), params }));

beforeEach(() => {
  pool.connect.mockReset();
  pool.query.mockReset();
  pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
});

describe('employee methods refuse a call without a business', () => {
  const calls = [
    ['listEmployees', () => HRModel.listEmployees(T, {})],
    ['getEmployee', () => HRModel.getEmployee(T, EMP)],
    ['createEmployee', () => HRModel.createEmployee(T, { name: 'x' })],
    ['updateEmployee', () => HRModel.updateEmployee(T, EMP, { name: 'y' })],
    ['deleteEmployee', () => HRModel.deleteEmployee(T, EMP)],
    ['listEmployees (scope without business)', () => HRModel.listEmployees({ tenantUuid: T }, {})],
  ];
  it.each(calls)('%s rejects with "scope required"', async (_n, call) => {
    await expect(Promise.resolve().then(call)).rejects.toMatchObject({ statusCode: 500, message: 'scope required' });
  });
});

describe('employees are read and changed per business', () => {
  it('the list filters by tenant AND business', async () => {
    await HRModel.listEmployees(SB, { search: 'rahim' });
    const [q] = sqls();
    expect(q.sql).toMatch(/e\.tenant_uuid = \$1/);
    expect(q.sql).toMatch(/e\.business_uuid = \$2/);
    expect(q.params.slice(0, 2)).toEqual([T, BIZ_B]);
  });

  it("an employee of business A is 404 while B is active (get, update, delete)", async () => {
    await expect(HRModel.getEmployee(SB, EMP)).rejects.toMatchObject({ statusCode: 404 });
    await expect(HRModel.updateEmployee(SB, EMP, { name: 'x' })).rejects.toMatchObject({ statusCode: 404 });
    await expect(HRModel.deleteEmployee(SB, EMP)).rejects.toMatchObject({ statusCode: 404 });
    for (const { sql, params } of sqls()) {
      expect(sql).toMatch(/business_uuid\s*=\s*\$\d/);
      expect(params).toContain(BIZ_B);
    }
  });
});

describe('createEmployee', () => {
  function db(count = 2) {
    const client = fakeClient([
      [/^SELECT COUNT\(\*\)::int AS cnt FROM hr\.employees/, [{ cnt: count }]],
      [/^INSERT INTO hr\.employees/, (p) => [{ employee_uuid: EMP, employee_code: p[1] }]],
    ]);
    pool.connect.mockResolvedValue(client);
    return client;
  }

  it("counts the code per business under a per-business lock (B starts at 0001 whatever A has)", async () => {
    const client = db(0);
    const emp = await HRModel.createEmployee(SB, { name: 'রহিম' }, USER_A);
    expect(emp.employee_code).toBe('EMP-0001');
    const [lock] = client.find(/pg_advisory_xact_lock/);
    expect(lock.params).toEqual([`hr.employees:${T}:${BIZ_B}`]);
    const [count] = client.find(/SELECT COUNT/);
    expect(count.sql).toMatch(/tenant_uuid = \$1 AND business_uuid = \$2/);
    expect(count.params).toEqual([T, BIZ_B]);
    const sqlList = client.sqls();
    expect(sqlList.findIndex((s) => /pg_advisory_xact_lock/.test(s))).toBeLessThan(sqlList.findIndex((s) => /SELECT COUNT/.test(s)));
  });

  it('continues the business\'s own count', async () => {
    db(7);
    expect((await HRModel.createEmployee(SB, { name: 'করিম' })).employee_code).toBe('EMP-0008');
  });

  it('stores the employee under the business of the scope', async () => {
    const client = db();
    await HRModel.createEmployee(SB, { name: 'রহিম' });
    const [insert] = client.find(/^INSERT INTO hr\.employees/);
    expect(insert.sql).toMatch(/business_uuid\)/);
    expect(insert.params[0]).toBe(T);
    expect(insert.params[insert.params.length - 1]).toBe(BIZ_B);
  });
});

describe('controller: the business comes from X-Business-Id', () => {
  const owner = () => bearer(USER_A, 'grameen_business_tenant');
  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_B);
    jest.spyOn(HRModel, 'listEmployees').mockResolvedValue([]);
    jest.spyOn(HRModel, 'getEmployee').mockResolvedValue({});
    jest.spyOn(HRModel, 'createEmployee').mockResolvedValue({});
    jest.spyOn(HRModel, 'updateEmployee').mockResolvedValue({});
    jest.spyOn(HRModel, 'deleteEmployee').mockResolvedValue();
  });
  afterEach(() => jest.restoreAllMocks());

  it('every employee endpoint passes the business scope to the model', async () => {
    const app = createApp();
    const h = { 'X-Business-Id': BIZ_B };
    await request(app).get('/api/v1/hr/employees').set(owner()).set(h);
    await request(app).get(`/api/v1/hr/employees/${EMP}`).set(owner()).set(h);
    await request(app).post('/api/v1/hr/employees').set(owner()).set(h).send({ name: 'রহিম' });
    await request(app).put(`/api/v1/hr/employees/${EMP}`).set(owner()).set(h).send({ name: 'করিম' });
    await request(app).delete(`/api/v1/hr/employees/${EMP}`).set(owner()).set(h);
    expect(BusinessScope.resolveBusiness).toHaveBeenCalledWith(TENANT_A, BIZ_B);
    expect(HRModel.listEmployees).toHaveBeenCalledWith(SB, expect.any(Object));
    expect(HRModel.getEmployee).toHaveBeenCalledWith(SB, EMP);
    expect(HRModel.createEmployee).toHaveBeenCalledWith(SB, expect.any(Object), USER_A);
    expect(HRModel.updateEmployee).toHaveBeenCalledWith(SB, EMP, expect.any(Object));
    expect(HRModel.deleteEmployee).toHaveBeenCalledWith(SB, EMP);
  });

  it("a business that is not the tenant's answers 403 and the model is not called", async () => {
    BusinessScope.resolveBusiness.mockRejectedValue(Object.assign(new Error('এই ব্যবসায় আপনার প্রবেশাধিকার নেই'), { statusCode: 403 }));
    const res = await request(createApp()).get('/api/v1/hr/employees').set(owner()).set('X-Business-Id', BIZ_A);
    expect(res.status).toBe(403);
    expect(HRModel.listEmployees).not.toHaveBeenCalled();
  });
});

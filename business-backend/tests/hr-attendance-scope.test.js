/**
 * Phase 5 gap fill: the attendance screen reads and writes the active business only, and gets plain dates.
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
const MemberModel = require('../src/models/MemberModel');
const { bearer, TENANT_A, USER_A, USER_B } = require('./helpers/auth');

const BIZ = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const EMP = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const calls = () => pool.query.mock.calls.map(([sql, params]) => ({ sql: String(sql).replace(/\s+/g, ' '), params }));

beforeEach(() => {
  pool.query.mockReset();
  pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
});
afterEach(() => jest.restoreAllMocks());

describe('listAttendance', () => {
  it('is limited to the business and sends the date as text', async () => {
    await HRModel.listAttendance(TENANT_A, { businessUuid: BIZ, startDate: '2026-11-01', endDate: '2026-11-30' });
    const [q] = calls();
    expect(q.sql).toContain('a.attendance_date::text AS attendance_date');
    expect(q.sql).toMatch(/e\.business_uuid = \$2/);
    expect(q.params.slice(0, 4)).toEqual([TENANT_A, BIZ, '2026-11-01', '2026-11-30']);
  });

  it('refuses a date that is not YYYY-MM-DD', async () => {
    await expect(HRModel.listAttendance(TENANT_A, { businessUuid: BIZ, startDate: 'today' }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(pool.query).not.toHaveBeenCalled();
  });
});

describe('upsertAttendance', () => {
  const answer = (employeeRows) => pool.query.mockImplementation(async (sql) => {
    if (/FROM hr\.employees/.test(String(sql))) return { rows: employeeRows };
    if (/INSERT INTO hr\.attendance/.test(String(sql))) return { rows: [{ attendance_uuid: 'a' }] };
    return { rows: [] };
  });

  it('finds the employee inside the business: another business is 404 and nothing is written', async () => {
    answer([]);
    await expect(HRModel.upsertAttendance(TENANT_A, EMP, { businessUuid: BIZ, status: 'present' }))
      .rejects.toMatchObject({ statusCode: 404 });
    const [lookup] = calls();
    expect(lookup.sql).toMatch(/business_uuid = \$3/);
    expect(lookup.params).toEqual([TENANT_A, EMP, BIZ]);
    expect(calls().some((c) => /INSERT INTO hr\.attendance/.test(c.sql))).toBe(false);
  });

  it('answers with the date as text', async () => {
    answer([{ business_uuid: BIZ }]);
    await HRModel.upsertAttendance(TENANT_A, EMP, { businessUuid: BIZ, attendanceDate: '2026-11-10', status: 'late' });
    expect(calls().pop().sql).toContain('attendance_date::text AS attendance_date');
  });

  it.each([
    [{ status: 'sleeping' }],
    [{ attendanceDate: '10/11/2026', status: 'present' }],
    [{ attendanceDate: '2026-02-30', status: 'present' }],
  ])('refuses %j', async (input) => {
    answer([{ business_uuid: BIZ }]);
    await expect(HRModel.upsertAttendance(TENANT_A, EMP, { businessUuid: BIZ, ...input }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(calls().some((c) => /INSERT INTO hr\.attendance/.test(c.sql))).toBe(false);
  });
});

describe('payroll covers every business of the tenant', () => {
  const RUN = 'abababab-abab-4bab-8bab-abababababab';
  const asManager = (business) => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({ tenant_uuid: TENANT_A, business_uuid: business, role: 'manager' });
    return bearer(USER_B, 'customer');
  };
  const calls = (app, auth) => [
    request(app).get('/api/v1/hr/payroll').set(auth),
    request(app).get(`/api/v1/hr/payroll/${RUN}`).set(auth),
    request(app).post('/api/v1/hr/payroll/process').set(auth).send({ year: 2026, month: 11 }),
    request(app).get(`/api/v1/hr/payroll/${RUN}/payslips/${EMP}`).set(auth),
  ];
  const methods = ['listPayrollRuns', 'getPayrollRun', 'processPayroll', 'getPayslip'];
  beforeEach(() => {
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    methods.forEach((m) => jest.spyOn(HRModel, m).mockResolvedValue({}));
  });

  it('is closed to staff tied to one business', async () => {
    const answers = await Promise.all(calls(createApp(), asManager(BIZ)));
    expect(answers.map((r) => r.status)).toEqual([403, 403, 403, 403]);
    expect(answers[0].body.message).toContain('সব ব্যবসা');
    methods.forEach((m) => expect(HRModel[m]).not.toHaveBeenCalled());
  });

  it('stays open to a manager of all businesses', async () => {
    const answers = await Promise.all(calls(createApp(), asManager(null)));
    expect(answers.map((r) => r.status)).toEqual([200, 200, 201, 200]);
    methods.forEach((m) => expect(HRModel[m]).toHaveBeenCalled());
  });
});

describe('the attendance endpoints pass the active business', () => {
  const owner = () => bearer(USER_A, 'grameen_business_tenant');
  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ);
    jest.spyOn(HRModel, 'listAttendance').mockResolvedValue([]);
    jest.spyOn(HRModel, 'upsertAttendance').mockResolvedValue({});
  });

  it('for reading and for marking', async () => {
    const app = createApp();
    await request(app).get('/api/v1/hr/attendance').set(owner()).set('X-Business-Id', BIZ);
    await request(app).post('/api/v1/hr/attendance').set(owner()).set('X-Business-Id', BIZ)
      .send({ employee_uuid: EMP, status: 'present' });
    expect(HRModel.listAttendance).toHaveBeenCalledWith(TENANT_A, expect.objectContaining({ businessUuid: BIZ }));
    expect(HRModel.upsertAttendance).toHaveBeenCalledWith(TENANT_A, EMP, expect.objectContaining({ businessUuid: BIZ, status: 'present' }));
  });
});

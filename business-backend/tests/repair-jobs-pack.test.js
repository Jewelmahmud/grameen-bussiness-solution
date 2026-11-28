jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
const repairJobRules = require('../src/warranty/repairJobRules');
const RepairJobModel = require('../src/models/RepairJobModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const JOB_1 = 'd1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };

afterEach(() => jest.restoreAllMocks());

describe('repairJobRules pure rules', () => {
  it('planCreateJob validates required customer & device fields and non-negative costs', () => {
    expect(() => repairJobRules.planCreateJob({ customer_name: 'রহিম', device_name: 'Phone' })).toThrow();
    expect(() => repairJobRules.planCreateJob({
      customer_name: 'রহিম', customer_phone: '01711111111', device_name: 'Phone', problem_description: 'Screen cracked', estimated_cost: -10,
    })).toThrow();

    const clean = repairJobRules.planCreateJob({
      customer_name: 'রহিম মিয়া',
      customer_phone: '01711111111',
      device_name: 'Samsung A54',
      problem_description: 'Display broken',
      estimated_cost: 2500,
      advance_paid: 500,
      promised_date: '2026-11-30',
    });
    expect(clean.estimated_cost).toBe(2500);
    expect(clean.advance_paid).toBe(500);
    expect(clean.promised_date).toBe('2026-11-30');
  });

  it('planUpdateJob enforces valid status transitions and computes total_cost & due_amount', () => {
    expect(() => repairJobRules.planUpdateJob(
      { status: 'delivered', parts_cost: 0, labor_cost: 0, advance_paid: 0 },
      { status: 'received' },
    )).toThrow();

    const next = repairJobRules.planUpdateJob(
      { status: 'ready', parts_cost: 1200, labor_cost: 500, advance_paid: 500 },
      { status: 'delivered', parts_cost: 1500, labor_cost: 500 },
      '2026-11-26',
    );
    expect(next.status).toBe('delivered');
    expect(next.total_cost).toBe(2000);
    expect(next.delivered_date).toBe('2026-11-26');
    expect(repairJobRules.computeJobTotals({ parts_cost: 1500, labor_cost: 500, advance_paid: 500 })).toEqual({
      parts_cost: 1500,
      labor_cost: 500,
      total_cost: 2000,
      advance_paid: 500,
      due_amount: 1500,
    });
  });
});

describe('RepairJobModel & /warranty/jobs routes', () => {
  it('createJob generates JOB-YYYYMM-#### under pg_advisory_xact_lock and updateJob transitions cleanly', async () => {
    const createClient = fakeClient([
      [/pg_advisory_xact_lock/, [{}]],
      [/COUNT\(\*\)/, [{ cnt: '0' }]],
      [/INSERT INTO warranty\.repair_jobs/, (p) => [{
        job_uuid: JOB_1,
        job_number: p[2],
        customer_name: p[5],
        customer_phone: p[6],
        device_name: p[7],
        status: 'received',
        parts_cost: '0.00',
        labor_cost: '0.00',
        total_cost: '0.00',
        advance_paid: '500.00',
        received_date: '2026-11-26',
      }]],
    ]);
    jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(createClient));

    const created = await RepairJobModel.createJob(SCOPE_A, {
      customer_name: 'করিম',
      customer_phone: '01811111111',
      device_name: 'iPhone 13',
      problem_description: 'Battery issue',
      advance_paid: 500,
    }, USER_A);
    expect(created.job_number).toMatch(/^JOB-\d{6}-0001$/);
    expect(created.status).toBe('received');

    const updateClient = fakeClient([
      [/FROM warranty\.repair_jobs[\s\S]*FOR UPDATE/, [{
        job_uuid: JOB_1, status: 'received', parts_cost: '0', labor_cost: '0', advance_paid: '500', delivered_date: null,
      }]],
      [/UPDATE warranty\.repair_jobs/, [{
        job_uuid: JOB_1, job_number: 'JOB-202611-0001', status: 'ready',
        parts_cost: '1000.00', labor_cost: '400.00', total_cost: '1400.00', advance_paid: '500.00',
        received_date: '2026-11-26', promised_date: '2026-11-28', delivered_date: null,
      }]],
    ]);
    SafeQuery.transaction.mockImplementation((fn) => fn(updateClient));
    const updated = await RepairJobModel.updateJob(SCOPE_A, JOB_1, {
      status: 'ready', parts_cost: 1000, labor_cost: 400,
    });
    expect(updated.status).toBe('ready');
    expect(updated.due_amount).toBe(900);
  });

  it('gracefully handles pre-migration 42P01 on listJobs GET vs 503 on write', async () => {
    const missing = Object.assign(new Error('relation "warranty.repair_jobs" does not exist'), { code: '42P01' });
    jest.spyOn(SafeQuery, 'execute').mockRejectedValue(missing);
    const list = await RepairJobModel.listJobs(SCOPE_A);
    expect(list).toEqual([]);

    jest.spyOn(SafeQuery, 'transaction').mockRejectedValue(missing);
    await expect(RepairJobModel.createJob(SCOPE_A, {
      customer_name: 'করিম', customer_phone: '01811111111', device_name: 'iPhone', problem_description: 'Screen',
    }, USER_A)).rejects.toMatchObject({ statusCode: 503 });
  });

  it('HTTP /warranty/jobs routes match before /:warrantyUuid and enforce serial_warranty feature', async () => {
    const app = createApp();
    expect((await request(app).get('/api/v1/warranty/jobs')).status).toBe(401);

    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'dokandar', features: ['pos', 'sales'], limits: {} });
    const denied = await request(app).get('/api/v1/warranty/jobs').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(denied.status).toBe(403);

    PlanModel.getForTenant.mockResolvedValue({ code: 'byabshayi', features: ['serial_warranty'], limits: {} });
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    jest.spyOn(RepairJobModel, 'listJobs').mockResolvedValue([{ job_uuid: JOB_1, job_number: 'JOB-202611-0001', status: 'received' }]);

    const res = await request(app).get('/api/v1/warranty/jobs').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(res.status).toBe(200);
    expect(res.body.data[0].job_number).toBe('JOB-202611-0001');
  });
});

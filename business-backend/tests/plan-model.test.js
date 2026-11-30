jest.mock('../src/config/database', () => require('./helpers/noDb'));

const SafeQuery = require('../src/utils/safeQuery');
const PlanModel = require('../src/models/PlanModel');
const SubscriptionLifecycleModel = require('../src/models/SubscriptionLifecycleModel');

const TENANT = '11111111-1111-4111-8111-111111111111';
const ON_FREE = /ON p\.code = COALESCE\(t\.plan_code, 'vendor_free'\)/;

let exec;
beforeEach(() => { exec = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ code: 'vendor_free' }] }); });
afterEach(() => jest.restoreAllMocks());

describe('a tenant with no plan is on the free plan', () => {
  it('PlanModel.getForTenant reads the free plan row for it', async () => {
    await PlanModel.getForTenant(TENANT);
    expect(exec.mock.calls[0][0]).toMatch(ON_FREE);
  });

  it('also on a database without the billing lifecycle columns', async () => {
    exec.mockRejectedValueOnce(Object.assign(new Error('no column'), { code: '42703' }));
    await PlanModel.getForTenant(TENANT);
    expect(exec.mock.calls[1][0]).toMatch(ON_FREE);
  });

  it('the billing screen reads the same plan and its code', async () => {
    await SubscriptionLifecycleModel.getCurrentForTenant(TENANT);
    const sql = exec.mock.calls[0][0];
    expect(sql).toMatch(ON_FREE);
    expect(sql).toMatch(/COALESCE\(t\.plan_code, 'vendor_free'\) AS plan_code/);
  });
});

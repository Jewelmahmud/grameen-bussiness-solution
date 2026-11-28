jest.mock('../src/config/database', () => require('./helpers/noDb'));

const SafeQuery = require('../src/utils/safeQuery');
const BusinessModel = require('../src/models/BusinessModel');

const TENANT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
afterEach(() => jest.restoreAllMocks());

describe('BusinessModel.updateSubscriptionPlan', () => {
  it.each(['vendor_free', 'dokandar', 'byabshayi', 'enterprise'])('puts the tenant on the %s plan by plan_code', async (code) => {
    const exec = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ tenant_uuid: TENANT, plan_code: code }] });
    await expect(BusinessModel.updateSubscriptionPlan(TENANT, code)).resolves.toMatchObject({ plan_code: code });
    const [sql, params] = exec.mock.calls[0];
    expect(sql).toMatch(/UPDATE core\.tenants/);
    expect(sql).toMatch(/plan_code = \$1/);
    expect(sql).toMatch(/subscription_status = 'active'/);
    expect(sql).toMatch(/FROM core\.subscription_plans WHERE code = \$1 AND is_active = true/);
    expect(sql).not.toMatch(/core\.subscription_plan\b(?!s)/); // no longer tied to the old enum
    expect(params).toEqual([code, TENANT, '1 month']);
  });

  it.each([
    ['monthly', '1 month'],
    ['annual', '1 year'],
    [undefined, '1 month'],
    ['weekly', '1 month'],
  ])('a %s payment runs the plan for %s', async (period, interval) => {
    const exec = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ tenant_uuid: TENANT, plan_code: 'dokandar' }] });
    await BusinessModel.updateSubscriptionPlan(TENANT, 'dokandar', period);
    const [sql, params] = exec.mock.calls[0];
    expect(sql).toMatch(/subscription_end_date = \(CASE WHEN plan_code = \$1 AND subscription_end_date >= CURRENT_DATE THEN subscription_end_date ELSE CURRENT_DATE END\) \+ \$3::interval/);
    expect(params).toEqual(['dokandar', TENANT, interval]);
  });

  it('paying again for the same active plan adds time instead of resetting it', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ tenant_uuid: TENANT, plan_code: 'dokandar' }] });
    await BusinessModel.updateSubscriptionPlan(TENANT, 'dokandar', 'monthly');
    const [sql] = exec.mock.calls[0];
    expect(sql).toMatch(/subscription_start_date = CASE WHEN plan_code = \$1 AND subscription_end_date >= CURRENT_DATE THEN subscription_start_date ELSE CURRENT_DATE END/);
  });

  it('runs inside a given transaction client', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute');
    const client = { query: jest.fn().mockResolvedValue({ rows: [{ tenant_uuid: TENANT, plan_code: 'dokandar' }] }) };
    await BusinessModel.updateSubscriptionPlan(TENANT, 'dokandar', 'annual', client);
    expect(client.query).toHaveBeenCalledTimes(1);
    expect(exec).not.toHaveBeenCalled();
  });

  it('fails when the plan does not exist or is retired (no row updated)', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    await expect(BusinessModel.updateSubscriptionPlan(TENANT, 'small_business')).rejects.toThrow(/plan/i);
  });

  it('rejects an invalid tenant id without querying', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute');
    await expect(BusinessModel.updateSubscriptionPlan('nope', 'dokandar')).rejects.toThrow(/tenant/i);
    expect(exec).not.toHaveBeenCalled();
  });
});

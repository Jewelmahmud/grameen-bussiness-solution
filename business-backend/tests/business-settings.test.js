/**
 * Phase 5 S5: per business invoice prefix, header, footer and terms, weekly off days and holidays;
 * invoices of a non-main branch carry its code; HR attendance and payroll use the working days.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const pool = require('../src/config/database');
const SafeQuery = require('../src/utils/safeQuery');
const rules = require('../src/settings/businessSettingsRules');
const { workingDaysOf, offDayReason, earnedSalary } = require('../src/hr/workingDays');
const BusinessSettingsModel = require('../src/models/BusinessSettingsModel');
const SaleModel = require('../src/models/SaleModel');
const HRModel = require('../src/models/HRModel');
const Bookkeeper = require('../src/finance/bookkeeper');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const MemberModel = require('../src/models/MemberModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A, USER_B } = require('./helpers/auth');

const BIZ = 'b1111111-1111-4111-8111-111111111111';
const S = { tenantUuid: TENANT_A, businessUuid: BIZ };
const WH = 'a1111111-1111-4111-8111-111111111111';
const BR = 'c1111111-1111-4111-8111-111111111111';
const EMP = 'e1111111-1111-4111-8111-111111111111';
const PROD = 'd1111111-1111-4111-8111-111111111111';

afterEach(() => jest.restoreAllMocks());

describe('settings rules', () => {
  it('clean a partial change', () => {
    expect(rules.planSettings({ number_prefix: ' dhk ', invoice_footer: ' ধন্যবাদ ', weekly_off_days: [5, '6', 5] }))
      .toEqual({ number_prefix: 'DHK', invoice_footer: 'ধন্যবাদ', weekly_off_days: [5, 6] });
    expect(rules.planSettings({ number_prefix: '' })).toEqual({ number_prefix: null });
    expect(rules.planSettings({})).toEqual({});
  });

  it.each([
    [{ number_prefix: 'a b' }], [{ number_prefix: 'TOOLONGPREFIX' }], [{ number_prefix: 'qtn' }], [{ number_prefix: 'SO' }],
    [{ weekly_off_days: [7] }], [{ weekly_off_days: [0, 1, 2, 3, 4, 5, 6] }], [{ weekly_off_days: 'friday' }],
  ])('refuse %j', (body) => {
    expect(() => rules.planSettings(body)).toThrow(expect.objectContaining({ statusCode: 400 }));
  });

  it('need a real date and a name for a holiday', () => {
    expect(rules.planHoliday({ holiday_date: '2026-12-16', name: ' বিজয় দিবস ' })).toEqual({ date: '2026-12-16', name: 'বিজয় দিবস' });
    expect(() => rules.planHoliday({ holiday_date: '2026-02-30', name: 'x' })).toThrow();
    expect(() => rules.planHoliday({ holiday_date: '2026-12-16', name: ' ' })).toThrow();
  });

  it('put the prefix and a branch code into an invoice number', () => {
    expect(rules.invoiceNumber({ stamp: '261128', random: 12345 })).toBe('POS-261128-12345');
    expect(rules.invoiceNumber({ prefix: 'DHK', branchCode: 'BR-001', stamp: '261128', random: 12345 })).toBe('DHK-BR-001-261128-12345');
    expect(rules.invoiceNumber({ prefix: 'ABCDEFGH', branchCode: 'X'.repeat(50), stamp: '261128', random: 99999 }).length).toBeLessThanOrEqual(50);
  });
});

describe('working days', () => {
  // November 2026: 30 days; Fridays are 6, 13, 20, 27.
  it('leave out weekly off days and holidays', () => {
    const out = workingDaysOf({ year: 2026, month: 11, weeklyOff: [5], holidays: ['2026-11-09', '2026-11-13'] });
    expect(out.count).toBe(25);
    expect(out.dates).not.toContain('2026-11-06');
    expect(workingDaysOf({ year: 2026, month: 11 }).count).toBe(30);
  });

  it('name why a day is off', () => {
    expect(offDayReason('2026-11-06', { weeklyOff: [5] })).toBe('weekend');
    expect(offDayReason('2026-11-09', { holidays: ['2026-11-09'] })).toBe('holiday');
    expect(offDayReason('2026-11-10', { weeklyOff: [5] })).toBeNull();
  });

  it('pay by days worked out of working days, never above the salary', () => {
    expect(earnedSalary(26000, 13, 26)).toBe(13000);
    expect(earnedSalary(26000, 30, 26)).toBe(26000);
    expect(earnedSalary(1000, 0, 0)).toBe(0);
  });
});

describe('invoice numbers of a sale', () => {
  const sell = async (settings) => {
    jest.spyOn(Bookkeeper, 'recordSale').mockResolvedValue(null);
    const client = fakeClient([
      [/FROM catalog\.products/, [{ product_uuid: PROD }]],
      [/number_prefix/, settings],
      [/FROM inventory\.warehouses/, [{ warehouse_uuid: WH }]],
      [/INSERT INTO sales\.orders/, (p) => [{ order_uuid: 'o', order_number: p[2] }]],
    ]);
    pool.connect.mockResolvedValue(client);
    await SaleModel.createOrder({ ...S, items: [{ product_uuid: PROD, quantity: 1, unit_price: 5 }] });
    return client;
  };

  it('carry the business prefix and the branch of the warehouse sold from', async () => {
    const client = await sell([{ number_prefix: 'DHK', branch_code: 'BR-002' }]);
    expect(client.find(/INSERT INTO sales\.orders/)[0].params[2]).toMatch(/^DHK-BR-002-\d{6}-\d{5}$/);
    const [lookup] = client.find(/number_prefix/);
    expect(lookup.sql).toContain('br.is_main = false');
    expect(lookup.params).toEqual([TENANT_A, BIZ, WH]);
  });

  it('stay as before when nothing is set', async () => {
    const client = await sell([]);
    expect(client.find(/INSERT INTO sales\.orders/)[0].params[2]).toMatch(/^POS-\d{6}-\d{5}$/);
  });
});

describe('payroll and attendance', () => {
  const payroll = async ({ offRows = [], holidayRows = [], present = 13 }) => {
    const client = fakeClient([
      [/SELECT run_uuid FROM hr\.payroll_runs/, []],
      [/FROM hr\.employees/, [{ employee_uuid: EMP, name: 'ক', base_salary: '26000', business_uuid: BIZ }]],
      [/FROM core\.business_settings/, offRows],
      [/FROM hr\.holidays/, holidayRows],
      [/INSERT INTO hr\.payroll_runs/, [{ run_uuid: 'run' }]],
      [/FROM hr\.attendance/, [{ working_days: present }]],
    ]);
    pool.connect.mockResolvedValue(client);
    await HRModel.processPayroll(TENANT_A, { year: 2026, month: 11 });
    const item = client.find(/INSERT INTO hr\.payroll_items/)[0].params;
    return { client, earned: item[4], worked: item[7], total: item[8] };
  };

  it('counts only presence on working days of the employee business', async () => {
    const out = await payroll({ offRows: [{ business_uuid: BIZ, weekly_off_days: [5] }] });
    expect(out.total).toBe(26);
    expect(out.worked).toBe(13);
    expect(out.earned).toBe(13000);
    const count = out.client.find(/FROM hr\.attendance/)[0];
    expect(count.sql).toContain('attendance_date = ANY($3::date[])');
    expect(count.params[2]).toHaveLength(26);
    expect(count.params[2]).not.toContain('2026-11-06');
  });

  it('is unchanged when nothing is configured', async () => {
    const out = await payroll({ present: 15 });
    expect(out.total).toBe(30);
    expect(out.earned).toBe(13000);
  });

  const mark = async (body, offRows = [{ weekly_off_days: [5] }]) => {
    const spy = jest.spyOn(SafeQuery, 'execute');
    pool.query.mockImplementation(async (sql) => {
      const text = String(sql);
      if (/FROM hr\.employees/.test(text)) return { rows: [{ business_uuid: BIZ }] };
      if (/FROM core\.business_settings/.test(text)) return { rows: offRows };
      if (/FROM hr\.holidays/.test(text)) return { rows: [] };
      return { rows: [{ attendance_uuid: 'a' }] };
    });
    await HRModel.upsertAttendance(TENANT_A, EMP, body);
    spy.mockRestore();
    return pool.query.mock.calls.pop()[1];
  };

  it('saves a day off as holiday unless a status is given', async () => {
    expect((await mark({ attendanceDate: '2026-11-06' }))[5]).toBe('holiday');
    expect((await mark({ attendanceDate: '2026-11-06', status: 'present' }))[5]).toBe('present');
    expect((await mark({ attendanceDate: '2026-11-10' }))[5]).toBe('present');
  });

  it('refuses an employee of another tenant', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await expect(HRModel.upsertAttendance(TENANT_A, EMP, {})).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('BusinessSettingsModel', () => {
  it('assigns a warehouse to a branch only when both are of the business', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValueOnce({ rows: [] });
    await expect(BusinessSettingsModel.setWarehouseBranch(S, WH, { branch_uuid: BR })).rejects.toMatchObject({ statusCode: 404 });
    const spy = jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({ rows: [{ branch_uuid: BR }] })
      .mockResolvedValueOnce({ rows: [{ warehouse_uuid: WH, branch_uuid: BR }] });
    await expect(BusinessSettingsModel.setWarehouseBranch(S, WH, { branch_uuid: BR })).resolves.toMatchObject({ branch_uuid: BR });
    expect(spy.mock.calls[spy.mock.calls.length - 1][1]).toEqual([BR, TENANT_A, BIZ, WH]);
  });

  it('refuses a second holiday on one date with a Bangla 409', async () => {
    jest.spyOn(SafeQuery, 'execute').mockRejectedValue(Object.assign(new Error('dup'), { code: '23505' }));
    await expect(BusinessSettingsModel.addHoliday(S, { holiday_date: '2026-12-16', name: 'x' })).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('routes', () => {
  const app = createApp();
  const owner = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(S);
  });

  it.each([
    ['get', '/api/v1/business-settings', 'get'],
    ['put', '/api/v1/business-settings', 'save'],
    ['post', '/api/v1/business-settings/holidays', 'addHoliday'],
    ['delete', `/api/v1/business-settings/holidays/${BR}`, 'deleteHoliday'],
    ['put', `/api/v1/business-settings/warehouses/${WH}`, 'setWarehouseBranch'],
  ])('%s %s for the owner', async (method, url, fn) => {
    const spy = jest.spyOn(BusinessSettingsModel, fn).mockResolvedValue({});
    const res = await request(app)[method](url).set(owner).send({});
    expect(res.status).toBeLessThan(300);
    expect(spy).toHaveBeenCalled();
  });

  it('lets staff read (for printing) but not change', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({ tenant_uuid: TENANT_A, role: 'cashier', business_uuid: null });
    jest.spyOn(BusinessSettingsModel, 'get').mockResolvedValue({});
    const save = jest.spyOn(BusinessSettingsModel, 'save');
    const staff = bearer(USER_B, 'saas_user');
    expect((await request(app).get('/api/v1/business-settings').set(staff)).status).toBe(200);
    expect((await request(app).put('/api/v1/business-settings').set(staff).send({})).status).toBe(403);
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a login with no tenant of its own and no membership', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(null);
    expect((await request(app).get('/api/v1/business-settings').set(bearer(USER_B, 'customer'))).status).toBe(403);
  });
});

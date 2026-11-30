/**
 * Opening balances and the default chart (owner decision 2026-11-20: books start the day they ship;
 * a tenant with earlier activity enters an opening balance per account). The other side of an
 * opening balance goes to Owner's Equity (3000) so the books still balance.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const AccountingModel = require('../src/models/AccountingModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const T = TENANT_A;
const BIZ = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0'; // the active business (Phase 1)
const SCOPE = { tenantUuid: T, businessUuid: BIZ };
const BusinessScope = require('../src/utils/businessScope');
// Phase 1: the API resolves the active business; these tests are about the endpoints, not that lookup.
beforeEach(() => { jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ); });
const CASH = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const PAYABLE = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002';
const SALES = 'cccccccc-cccc-4ccc-8ccc-000000000003';

function db({ account = { account_uuid: CASH, account_code: '1000', account_type: 'asset', opening_balance: '0.00' }, ledgerUsed = false } = {}) {
  const client = fakeClient([
    [/^SELECT account_uuid, account_code, account_type, opening_balance FROM finance\.chart_of_accounts WHERE tenant_uuid=\$1 AND business_uuid=\$3 AND account_uuid=\$2 FOR UPDATE/, account ? [account] : []],
    [/^SELECT 1 FROM finance\.general_ledger WHERE tenant_uuid=\$1 AND business_uuid=\$3 AND account_uuid=\$2/, ledgerUsed ? [{}] : []],
    [/^INSERT INTO finance\.chart_of_accounts/, []],
    [/^UPDATE finance\.chart_of_accounts SET opening_balance = \$3/, (p) => [{ account_uuid: p[1], opening_balance: p[2], current_balance: p[2] }]],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}
beforeEach(() => pool.connect.mockReset());

describe('AccountingModel.setOpeningBalance', () => {
  const set = (uuid, amount) => AccountingModel.setOpeningBalance(SCOPE, uuid, amount);
  const plug = (client) => client.find(/^UPDATE finance\.chart_of_accounts SET opening_balance = opening_balance \+ \$2/);

  it('an asset opening balance sets the account and credits owner\'s equity by the same amount', async () => {
    const client = db();
    const out = await set(CASH, 500);
    expect(client.find(/^UPDATE finance\.chart_of_accounts SET opening_balance = \$3/)[0].params).toEqual([T, CASH, 500, BIZ]);
    expect(out).toMatchObject({ opening_balance: 500, current_balance: 500 });
    expect(plug(client)[0].params).toEqual([T, 500, BIZ]);
    expect(plug(client)[0].sql).toMatch(/account_code = '3000'/);
    expect(client.sqls()).toContain('COMMIT');
  });

  it('a liability opening balance reduces owner\'s equity (the business starts owing money)', async () => {
    const client = db({ account: { account_uuid: PAYABLE, account_code: '2000', account_type: 'liability', opening_balance: '0.00' } });
    await set(PAYABLE, 300);
    expect(plug(client)[0].params).toEqual([T, -300, BIZ]);
  });

  it('changing an earlier opening balance moves equity only by the difference', async () => {
    const client = db({ account: { account_uuid: CASH, account_code: '1000', account_type: 'asset', opening_balance: '500.00' } });
    await set(CASH, 200);
    expect(plug(client)[0].params).toEqual([T, -300, BIZ]);
  });

  it('makes sure the default chart exists before it plugs equity', async () => {
    const client = db();
    await set(CASH, 100);
    const sqls = client.sqls();
    expect(sqls.findIndex((s) => /^INSERT INTO finance\.chart_of_accounts/.test(s))).toBeGreaterThan(-1);
    expect(sqls.findIndex((s) => /^INSERT INTO finance\.chart_of_accounts/.test(s)))
      .toBeLessThan(sqls.findIndex((s) => /SET opening_balance = opening_balance \+/.test(s)));
  });

  it('GUARD: refused once the account has ledger entries (409), nothing changes', async () => {
    const client = db({ ledgerUsed: true });
    await expect(set(CASH, 500)).rejects.toMatchObject({ statusCode: 409 });
    expect(client.find(/^UPDATE finance\.chart_of_accounts/)).toHaveLength(0);
    expect(client.sqls()).toContain('ROLLBACK');
  });

  it('GUARD: only assets and liabilities can have an opening balance', async () => {
    db({ account: { account_uuid: SALES, account_code: '4000', account_type: 'revenue', opening_balance: '0.00' } });
    await expect(set(SALES, 100)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('GUARD: unknown account is a 404; a bad amount or id never opens a transaction', async () => {
    db({ account: null });
    await expect(set(CASH, 100)).rejects.toMatchObject({ statusCode: 404 });
    pool.connect.mockReset();
    await expect(set(CASH, 'abc')).rejects.toMatchObject({ statusCode: 400 });
    await expect(set(CASH, 1e12)).rejects.toMatchObject({ statusCode: 400 });
    await expect(set('not-a-uuid', 5)).rejects.toMatchObject({ statusCode: 400 });
    expect(pool.connect).not.toHaveBeenCalled();
  });
});

describe('AccountingModel.createAccount with an opening balance', () => {
  it('also credits owner\'s equity, in the same transaction', async () => {
    const client = fakeClient([
      [/^INSERT INTO finance\.chart_of_accounts \(tenant_uuid, business_uuid, account_code, account_name, account_name_bn, account_type, account_category, parent_account_uuid, opening_balance/, (p) => [{ account_uuid: CASH, opening_balance: p[7] }]],
    ]);
    pool.connect.mockResolvedValue(client);
    await AccountingModel.createAccount(SCOPE, { account_code: '1001', account_name: 'Petty cash', account_type: 'asset', opening_balance: 250 }, USER_A);
    const plug = client.find(/SET opening_balance = opening_balance \+ \$2/);
    expect(plug).toHaveLength(1);
    expect(plug[0].params).toEqual([T, 250, BIZ]);
    expect(client.sqls()).toContain('COMMIT');
  });

  it('no equity change when there is no opening balance', async () => {
    const client = fakeClient([
      [/^INSERT INTO finance\.chart_of_accounts \(tenant_uuid, business_uuid, account_code/, [{ account_uuid: CASH, opening_balance: 0 }]],
    ]);
    pool.connect.mockResolvedValue(client);
    await AccountingModel.createAccount(SCOPE, { account_code: '1002', account_name: 'X', account_type: 'asset' }, USER_A);
    expect(client.find(/SET opening_balance = opening_balance \+ \$2/)).toHaveLength(0);
  });
});

describe('AccountingModel.seedDefaultAccounts', () => {
  it('creates the missing default accounts and returns the chart', async () => {
    const client = fakeClient([[/^INSERT INTO finance\.chart_of_accounts/, []]]);
    pool.connect.mockResolvedValue(client);
    jest.spyOn(AccountingModel, 'listAccounts').mockResolvedValue([{ account_code: '1000' }]);
    const out = await AccountingModel.seedDefaultAccounts(SCOPE);
    expect(client.find(/^INSERT INTO finance\.chart_of_accounts/)).toHaveLength(1);
    expect(out).toEqual([{ account_code: '1000' }]);
    AccountingModel.listAccounts.mockRestore();
  });
});

describe('API: default accounts and opening balance', () => {
  let app;
  const owner = () => bearer(USER_A, 'grameen_business_tenant');
  beforeEach(() => {
    app = createApp();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(AccountingModel, 'seedDefaultAccounts').mockResolvedValue([{ account_code: '1000' }]);
    jest.spyOn(AccountingModel, 'setOpeningBalance').mockResolvedValue({ account_uuid: CASH, opening_balance: 500 });
  });
  afterEach(() => jest.restoreAllMocks());

  it('POST /finance/accounts/defaults needs a login and seeds the caller\'s tenant', async () => {
    expect((await request(app).post('/api/v1/finance/accounts/defaults')).status).toBe(401);
    const res = await request(app).post('/api/v1/finance/accounts/defaults').set(owner());
    expect(res.status).toBe(200);
    expect(AccountingModel.seedDefaultAccounts).toHaveBeenCalledWith(SCOPE);
    expect(res.body.data).toEqual([{ account_code: '1000' }]);
  });

  it('PUT /finance/accounts/:id/opening-balance sets it for the caller\'s tenant', async () => {
    const res = await request(app).put(`/api/v1/finance/accounts/${CASH}/opening-balance`).set(owner()).send({ amount: 500, tenant_uuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });
    expect(res.status).toBe(200);
    expect(AccountingModel.setOpeningBalance).toHaveBeenCalledWith(SCOPE, CASH, 500);
  });

  it('passes the model\'s status and message through', async () => {
    AccountingModel.setOpeningBalance.mockRejectedValue(Object.assign(new Error('লেনদেন শুরু হয়েছে'), { statusCode: 409 }));
    const res = await request(app).put(`/api/v1/finance/accounts/${CASH}/opening-balance`).set(owner()).send({ amount: 5 });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('লেনদেন শুরু হয়েছে');
  });
});

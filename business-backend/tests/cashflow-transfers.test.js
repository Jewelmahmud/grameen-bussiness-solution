jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const pool = require('../src/config/database');
const { cashFlowStatement } = require('../src/finance/ledgerReports');
const LedgerReportModel = require('../src/models/LedgerReportModel');
const AccountingModel = require('../src/models/AccountingModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };
const ACC_CASH = 'acc00000-0000-4000-8000-000000001000';
const ACC_BANK = 'acc00000-0000-4000-8000-000000001010';
const ACC_MOBILE = 'acc00000-0000-4000-8000-000000001020';
const ACC_SALES = 'acc00000-0000-4000-8000-000000004000';
const ENTRY_TRF = 'e3333333-3333-4333-8333-333333333333';

describe('Cash Flow Statement pure calculation', () => {
  it('groups operating, investing, financing, and internal transfers while reconciling opening + net = closing', () => {
    const accounts = [
      {
        account_uuid: ACC_CASH,
        account_code: '1000',
        account_name: 'Cash',
        account_name_bn: 'নগদ',
        account_type: 'asset',
        account_category: 'current_asset',
        opening_balance: '10000.00',
        before_debit: '2000.00',
        before_credit: '500.00',
        debit: '8000.00',
        credit: '3500.00',
      },
      {
        account_uuid: ACC_BANK,
        account_code: '1010',
        account_name: 'Bank',
        account_name_bn: 'ব্যাংক',
        account_type: 'asset',
        account_category: 'current_asset',
        opening_balance: '5000.00',
        before_debit: '0.00',
        before_credit: '0.00',
        debit: '2000.00',
        credit: '0.00',
      },
      {
        account_uuid: ACC_SALES,
        account_code: '4000',
        account_name: 'Sales',
        account_name_bn: 'বিক্রয়',
        account_type: 'revenue',
        account_category: 'operating_revenue',
        opening_balance: '0.00',
        before_debit: '0.00',
        before_credit: '0.00',
        debit: '0.00',
        credit: '5000.00',
      },
    ];

    const glLines = [
      {
        date: '2026-11-05',
        account_uuid: ACC_CASH,
        account_code: '1000',
        account_name: 'Cash',
        account_name_bn: 'নগদ',
        entry_number: 'JE-1',
        reference_type: 'sale',
        description: 'বিক্রয় #1',
        debit: 5000,
        credit: 0,
        counterparts: ['revenue:operating_revenue:4000'],
      },
      {
        date: '2026-11-06',
        account_uuid: ACC_CASH,
        account_code: '1000',
        account_name: 'Cash',
        account_name_bn: 'নগদ',
        entry_number: 'JE-2',
        reference_type: 'expense',
        description: 'ভাড়া',
        debit: 0,
        credit: 500,
        counterparts: ['expense:operating_expense:5100'],
      },
      {
        date: '2026-11-07',
        account_uuid: ACC_CASH,
        account_code: '1000',
        account_name: 'Cash',
        account_name_bn: 'নগদ',
        entry_number: 'JE-3',
        reference_type: 'manual',
        description: 'যন্ত্রপাতি ক্রয়',
        debit: 0,
        credit: 1000,
        counterparts: ['asset:fixed_asset:1500'],
      },
      {
        date: '2026-11-08',
        account_uuid: ACC_CASH,
        account_code: '1000',
        account_name: 'Cash',
        account_name_bn: 'নগদ',
        entry_number: 'JE-4',
        reference_type: 'manual',
        description: 'নতুন মূলধন',
        debit: 3000,
        credit: 0,
        counterparts: ['equity:owners_equity:3000'],
      },
      {
        date: '2026-11-10',
        account_uuid: ACC_CASH,
        account_code: '1000',
        account_name: 'Cash',
        account_name_bn: 'নগদ',
        entry_number: 'TRF-202611-0001',
        reference_type: 'account_transfer',
        description: 'ব্যাংকে জমা',
        debit: 0,
        credit: 2000,
        counterparts: ['asset:current_asset:1010'],
      },
      {
        date: '2026-11-10',
        account_uuid: ACC_BANK,
        account_code: '1010',
        account_name: 'Bank',
        account_name_bn: 'ব্যাংক',
        entry_number: 'TRF-202611-0001',
        reference_type: 'account_transfer',
        description: 'ব্যাংকে জমা',
        debit: 2000,
        credit: 0,
        counterparts: ['asset:current_asset:1000'],
      },
    ];

    const report = cashFlowStatement(accounts, glLines);
    expect(report.opening_cash).toBe(16500);
    expect(report.operating.total).toBe(4500);
    expect(report.investing.total).toBe(-1000);
    expect(report.financing.total).toBe(3000);
    expect(report.internal_transfers.total).toBe(0);
    expect(report.internal_transfers.items).toHaveLength(2);
    expect(report.net_change).toBe(6500);
    expect(report.closing_cash).toBe(23000);
    expect(report.reconciled).toBe(true);
    expect(report.accounts).toHaveLength(2);
  });
});

describe('Account Transfers & Cash Flow Model + Routes', () => {
  afterEach(() => jest.restoreAllMocks());

  it('rejects transferring to the same account with 400', async () => {
    await expect(
      AccountingModel.createAccountTransfer(SCOPE_A, {
        from_account_uuid: ACC_CASH,
        to_account_uuid: ACC_CASH,
        amount: 500,
      }, USER_A),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('creates a balanced posted account transfer journal entry and updates both balances', async () => {
    const client = fakeClient([
      [/FROM finance\.chart_of_accounts[\s\S]*account_uuid = ANY/, [
        { account_uuid: ACC_CASH, account_code: '1000', account_name: 'Cash', account_name_bn: 'নগদ', account_type: 'asset', is_active: true, current_balance: '10000.00' },
        { account_uuid: ACC_BANK, account_code: '1010', account_name: 'Bank', account_name_bn: 'ব্যাংক', account_type: 'asset', is_active: true, current_balance: '2000.00' },
      ]],
      [/pg_advisory_xact_lock/, [{}]],
      [/SELECT COUNT\(\*\) AS cnt FROM finance\.journal_entries/, [{ cnt: '3' }]],
      [/INSERT INTO finance\.journal_entries/, (p) => [{
        entry_uuid: ENTRY_TRF,
        entry_number: p[2],
        entry_date: p[3],
        description: p[4],
        reference_number: p[5],
        total_debit: '1500.00',
        status: 'posted',
      }]],
      [/INSERT INTO finance\.journal_entry_lines/, [{}]],
      [/COALESCE\(current_balance, 0\) AS balance/, [{ balance: '10000.00' }]],
      [/INSERT INTO finance\.general_ledger/, [{}]],
      [/UPDATE finance\.chart_of_accounts/, [{}]],
    ]);
    pool.connect = jest.fn().mockResolvedValue(client);

    const res = await AccountingModel.createAccountTransfer(SCOPE_A, {
      from_account_uuid: ACC_CASH,
      to_account_uuid: ACC_BANK,
      amount: 1500,
      transfer_date: '2026-11-26',
      description: 'ব্যাংকে নগদ জমা',
    }, USER_A);

    expect(res.entry_number).toMatch(/^TRF-\d{6}-0004$/);
    expect(res.amount).toBe(1500);
    expect(res.from_account.account_uuid).toBe(ACC_CASH);
    expect(res.to_account.account_uuid).toBe(ACC_BANK);
    expect(client.find(/^INSERT INTO finance\.journal_entry_lines/)).toHaveLength(2);
    expect(client.find(/^INSERT INTO finance\.general_ledger/)).toHaveLength(2);
  });

  it('rejects transfers involving non-asset accounts', async () => {
    const client = fakeClient([
      [/FROM finance\.chart_of_accounts[\s\S]*account_uuid = ANY/, [
        { account_uuid: ACC_CASH, account_code: '1000', account_name: 'Cash', account_type: 'asset', is_active: true },
        { account_uuid: ACC_SALES, account_code: '4000', account_name: 'Sales', account_type: 'revenue', is_active: true },
      ]],
    ]);
    pool.connect = jest.fn().mockResolvedValue(client);

    await expect(
      AccountingModel.createAccountTransfer(SCOPE_A, {
        from_account_uuid: ACC_CASH,
        to_account_uuid: ACC_SALES,
        amount: 500,
      }, USER_A),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('HTTP routes GET /finance/reports/cash-flow, GET /finance/transfers, POST /finance/transfers work end-to-end', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({
      code: 'byabshayi',
      features: ['accounting', 'finance'],
      limits: {},
    });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    jest.spyOn(LedgerReportModel, 'cashFlow').mockResolvedValue({
      period: { start_date: '2026-11-01', end_date: '2026-11-26' },
      opening_cash: 10000,
      operating: { items: [], total: 2000 },
      investing: { items: [], total: 0 },
      financing: { items: [], total: 0 },
      internal_transfers: { items: [], total: 0 },
      net_change: 2000,
      closing_cash: 12000,
      reconciled: true,
      accounts: [],
    });
    jest.spyOn(AccountingModel, 'listAccountTransfers').mockResolvedValue([
      { entry_uuid: ENTRY_TRF, entry_number: 'TRF-202611-0001', transfer_date: '2026-11-26', amount: 500, from_account_uuid: ACC_CASH, from_account_name: 'নগদ', to_account_uuid: ACC_MOBILE, to_account_name: 'বিকাশ/নগদ' },
    ]);
    jest.spyOn(AccountingModel, 'createAccountTransfer').mockResolvedValue({
      entry_uuid: ENTRY_TRF, entry_number: 'TRF-202611-0002', transfer_date: '2026-11-26', amount: 750,
    });

    const app = createApp();
    const cf = await request(app)
      .get('/api/v1/finance/reports/cash-flow?start_date=2026-11-01&end_date=2026-11-26')
      .set(bearer(USER_A, 'grameen_business_tenant'));
    expect(cf.status).toBe(200);
    expect(cf.body.data.closing_cash).toBe(12000);

    const listRes = await request(app)
      .get('/api/v1/finance/transfers')
      .set(bearer(USER_A, 'grameen_business_tenant'));
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const postRes = await request(app)
      .post('/api/v1/finance/transfers')
      .set(bearer(USER_A, 'grameen_business_tenant'))
      .send({ from_account_uuid: ACC_CASH, to_account_uuid: ACC_MOBILE, amount: 750 });
    expect(postRes.status).toBe(201);
    expect(postRes.body.data.entry_number).toBe('TRF-202611-0002');
  });
});

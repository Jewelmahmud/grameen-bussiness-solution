jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const AccountingControlModel = require('../src/models/AccountingControlModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const {
  planFiscalPeriod,
  buildYearEndClosingLines,
  computeReconciliationSummary,
  planCheque,
  validateChequeTransition,
  planPettyCashVoucher,
} = require('../src/finance/accountingControlRules');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };
const ACC_EQUITY = 'acc00000-0000-4000-8000-000000003000';
const ACC_SALES = 'acc00000-0000-4000-8000-000000004000';
const ACC_EXP = 'acc00000-0000-4000-8000-000000005100';
const ACC_BANK = 'acc00000-0000-4000-8000-000000001010';
const PERIOD_1 = 'p1111111-1111-4111-8111-111111111111';
const BANK_1 = 'ba111111-1111-4111-8111-111111111111';
const CHQ_1 = 'ch111111-1111-4111-8111-111111111111';

describe('accountingControlRules (pure)', () => {
  test('planFiscalPeriod validates dates and period_type', () => {
    const plan = planFiscalPeriod({
      name: 'FY 2025-26',
      period_type: 'year',
      start_date: '2025-07-01',
      end_date: '2026-06-30',
    });
    expect(plan).toEqual({
      name: 'FY 2025-26',
      periodType: 'year',
      startDate: '2025-07-01',
      endDate: '2026-06-30',
      notes: null,
    });
    expect(() => planFiscalPeriod({
      name: 'Bad',
      start_date: '2026-06-30',
      end_date: '2026-06-01',
    })).toThrow();
  });

  test('buildYearEndClosingLines produces balanced lines transferring net income to equity', () => {
    const res = buildYearEndClosingLines({
      accounts: [
        { account_uuid: ACC_SALES, account_type: 'revenue', account_name: 'Sales', net_credit: 10000, net_debit: 0 },
        { account_uuid: ACC_EXP, account_type: 'expense', account_name: 'Rent', net_debit: 3500, net_credit: 0 },
      ],
      equityAccountUuid: ACC_EQUITY,
    });
    expect(res.netIncome).toBe(6500);
    const totalDr = res.lines.reduce((s, l) => s + l.debit_amount, 0);
    const totalCr = res.lines.reduce((s, l) => s + l.credit_amount, 0);
    expect(totalDr).toBe(10000);
    expect(totalCr).toBe(10000);
    expect(res.lines.find((l) => l.account_uuid === ACC_EQUITY).credit_amount).toBe(6500);
  });

  test('computeReconciliationSummary computes cleared balance, outstanding items and difference', () => {
    const summary = computeReconciliationSummary({
      openingBalance: 1000,
      statementBalance: 1800,
      entries: [
        { ledger_uuid: 'l1', debit_amount: 1000, credit_amount: 0 },
        { ledger_uuid: 'l2', debit_amount: 0, credit_amount: 200 },
        { ledger_uuid: 'l3', debit_amount: 500, credit_amount: 0 },
      ],
      clearedIds: ['l1', 'l2'],
    });
    expect(summary.bookBalance).toBe(2300);
    expect(summary.clearedBalance).toBe(1800);
    expect(summary.outstandingDeposits).toBe(500);
    expect(summary.outstandingWithdrawals).toBe(0);
    expect(summary.difference).toBe(0);
    expect(summary.isReconciled).toBe(true);
  });

  test('planCheque and validateChequeTransition enforce valid PDC rules and status moves', () => {
    const chq = planCheque({
      cheque_number: 'CHQ-1001',
      direction: 'received',
      bank_name: 'Sonali Bank',
      party_name: 'Karim Traders',
      issue_date: '2026-11-28',
      maturity_date: '2026-12-15',
      amount: 25000,
    });
    expect(chq.amount).toBe(25000);
    expect(chq.direction).toBe('received');
    expect(() => validateChequeTransition('pending', 'deposited')).not.toThrow();
    expect(() => validateChequeTransition('deposited', 'cleared')).not.toThrow();
    expect(() => validateChequeTransition('cleared', 'bounced')).toThrow();
    expect(() => validateChequeTransition('cancelled', 'cleared')).toThrow();
  });

  test('planPettyCashVoucher validates replenish and disburse vouchers', () => {
    const v = planPettyCashVoucher({
      voucher_type: 'disburse',
      amount: 350,
      purpose: 'Tea & snacks',
      payee: 'Office boy',
      voucher_date: '2026-11-28',
    }, { today: '2026-11-28' });
    expect(v).toMatchObject({ voucherType: 'disburse', amount: 350, purpose: 'Tea & snacks' });
    expect(() => planPettyCashVoucher({ voucher_type: 'disburse', amount: -10, purpose: 'bad' })).toThrow();
  });
});

describe('Accounting controls HTTP routes', () => {
  const app = createApp();
  const token = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(TenantContext, 'resolve').mockResolvedValue({ tenantUuid: TENANT_A, businessUuid: BIZ_A, userUuid: USER_A, role: 'owner', member: null });
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'byabshayi', features: ['accounting'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  });

  test('GET & POST /api/v1/finance/fiscal-periods and close', async () => {
    jest.spyOn(AccountingControlModel, 'listFiscalPeriods').mockResolvedValue([
      { period_uuid: PERIOD_1, name: 'Nov 2026', status: 'open' },
    ]);
    jest.spyOn(AccountingControlModel, 'createFiscalPeriod').mockResolvedValue({
      period_uuid: PERIOD_1, name: 'Nov 2026', status: 'open',
    });
    jest.spyOn(AccountingControlModel, 'closeFiscalPeriod').mockResolvedValue({
      period_uuid: PERIOD_1, status: 'closed', net_income: 5000,
    });

    const listRes = await request(app).get('/api/v1/finance/fiscal-periods').set(token);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const createRes = await request(app)
      .post('/api/v1/finance/fiscal-periods')
      .set(token)
      .send({ name: 'Nov 2026', period_type: 'month', start_date: '2026-11-01', end_date: '2026-11-30' });
    expect(createRes.status).toBe(201);

    const closeRes = await request(app)
      .post(`/api/v1/finance/fiscal-periods/${PERIOD_1}/close`)
      .set(token)
      .send({ post_closing_entry: true });
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.data.status).toBe('closed');
  });

  test('Bank accounts, bank book and reconciliation routes', async () => {
    jest.spyOn(AccountingControlModel, 'listBankAccounts').mockResolvedValue([
      { bank_account_uuid: BANK_1, bank_name: 'DBBL', account_number: '101-202', current_balance: 50000 },
    ]);
    jest.spyOn(AccountingControlModel, 'createBankAccount').mockResolvedValue({
      bank_account_uuid: BANK_1, bank_name: 'DBBL', account_uuid: ACC_BANK,
    });
    jest.spyOn(AccountingControlModel, 'getBankBook').mockResolvedValue({
      bankAccount: { bank_account_uuid: BANK_1, bank_name: 'DBBL' },
      openingBalance: 10000,
      closingBalance: 50000,
      entries: [],
    });
    jest.spyOn(AccountingControlModel, 'reconcileBankAccount').mockResolvedValue({
      reconciliation_uuid: 'r1', difference: 0, status: 'completed',
    });

    const listRes = await request(app).get('/api/v1/finance/bank-accounts').set(token);
    expect(listRes.status).toBe(200);

    const createRes = await request(app)
      .post('/api/v1/finance/bank-accounts')
      .set(token)
      .send({ bank_name: 'DBBL', account_number: '101-202', account_uuid: ACC_BANK });
    expect(createRes.status).toBe(201);

    const bookRes = await request(app).get(`/api/v1/finance/bank-accounts/${BANK_1}/book`).set(token);
    expect(bookRes.status).toBe(200);
    expect(bookRes.body.data.closingBalance).toBe(50000);

    const recRes = await request(app)
      .post(`/api/v1/finance/bank-accounts/${BANK_1}/reconcile`)
      .set(token)
      .send({ statement_date: '2026-11-28', statement_balance: 50000, cleared_ledger_uuids: [] });
    expect(recRes.status).toBe(201);
  });

  test('Cheques and petty cash routes', async () => {
    jest.spyOn(AccountingControlModel, 'listCheques').mockResolvedValue([
      { cheque_uuid: CHQ_1, cheque_number: 'CHQ-001', status: 'pending', amount: 5000 },
    ]);
    jest.spyOn(AccountingControlModel, 'createCheque').mockResolvedValue({
      cheque_uuid: CHQ_1, cheque_number: 'CHQ-001', status: 'pending',
    });
    jest.spyOn(AccountingControlModel, 'updateChequeStatus').mockResolvedValue({
      cheque_uuid: CHQ_1, status: 'cleared',
    });
    jest.spyOn(AccountingControlModel, 'listPettyCash').mockResolvedValue({
      balance: 2500,
      vouchers: [{ voucher_number: 'PCV-202611-0001', voucher_type: 'replenish', amount: 2500 }],
    });
    jest.spyOn(AccountingControlModel, 'createPettyCashVoucher').mockResolvedValue({
      voucher_number: 'PCV-202611-0002', voucher_type: 'disburse', amount: 300,
    });

    const chqList = await request(app).get('/api/v1/finance/cheques').set(token);
    expect(chqList.status).toBe(200);

    const chqCreate = await request(app)
      .post('/api/v1/finance/cheques')
      .set(token)
      .send({ cheque_number: 'CHQ-001', direction: 'received', bank_name: 'DBBL', party_name: 'Rahim', issue_date: '2026-11-28', maturity_date: '2026-12-10', amount: 5000 });
    expect(chqCreate.status).toBe(201);

    const chqPatch = await request(app)
      .patch(`/api/v1/finance/cheques/${CHQ_1}/status`)
      .set(token)
      .send({ status: 'cleared' });
    expect(chqPatch.status).toBe(200);
    expect(chqPatch.body.data.status).toBe('cleared');

    const pcList = await request(app).get('/api/v1/finance/petty-cash').set(token);
    expect(pcList.status).toBe(200);
    expect(pcList.body.data.balance).toBe(2500);

    const pcCreate = await request(app)
      .post('/api/v1/finance/petty-cash')
      .set(token)
      .send({ voucher_type: 'disburse', amount: 300, purpose: 'Stationery' });
    expect(pcCreate.status).toBe(201);
  });
});

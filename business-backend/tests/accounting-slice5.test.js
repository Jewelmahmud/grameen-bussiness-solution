jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const pool = require('../src/config/database');
const rules = require('../src/finance/postingRules');
const { ACCOUNT, DEFAULT_ACCOUNTS } = require('../src/finance/defaultChart');
const Bookkeeper = require('../src/finance/bookkeeper');
const AccountingModel = require('../src/models/AccountingModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const MemberModel = require('../src/models/MemberModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };
const ACC_EXP_CUSTOM = 'acc00000-0000-4000-8000-000000005200';
const ACC_CASH = 'acc00000-0000-4000-8000-000000001000';
const ACC_SALES = 'acc00000-0000-4000-8000-000000004000';
const ENTRY_ORIG = 'e1111111-1111-4111-8111-111111111111';
const ENTRY_REV = 'e2222222-2222-4222-8222-222222222222';
const P1 = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const P2 = 'cccccccc-cccc-4ccc-8ccc-000000000002';

const ACC_ID = (code) => `acc00000-0000-4000-8000-${String(code).padStart(12, '0')}`;
const TYPES = {
  1000: 'asset', 1010: 'asset', 1020: 'asset', 1100: 'asset', 1200: 'asset',
  2000: 'liability', 2100: 'liability', 3000: 'equity',
  4000: 'revenue', 4100: 'revenue',
  5000: 'expense', 5100: 'expense', 5150: 'expense', 5160: 'expense',
};

const sum = (lines, side) => Math.round(lines.reduce((s, l) => s + l[side], 0) * 100) / 100;
const line = (e, code) => e.lines.find((l) => l.code === code);

describe('Accounting Slice 5: Default Chart & Pure Posting Rules', () => {
  it('defines TAX_PAYABLE (2100), SHIPPING_INCOME (4100), DAMAGED_LOSS (5150), SHIPPING_EXPENSE (5160)', () => {
    expect(ACCOUNT.TAX_PAYABLE).toBe('2100');
    expect(ACCOUNT.SHIPPING_INCOME).toBe('4100');
    expect(ACCOUNT.DAMAGED_LOSS).toBe('5150');
    expect(ACCOUNT.SHIPPING_EXPENSE).toBe('5160');
    expect(DEFAULT_ACCOUNTS).toHaveLength(16); // 1150 supplier advances + 5170 bad debt added 2026-11-28
  });

  it('saleEntry splits out tax payable (2100) and shipping income (4100) while balancing', () => {
    const e = rules.saleEntry({
      number: 'POS-99',
      date: '2026-11-26',
      total: 1200,
      tax: 150,
      shipping: 50,
      methodType: 'cash',
      cogs: 600,
    });
    expect(line(e, ACCOUNT.CASH).debit).toBe(1200);
    expect(line(e, ACCOUNT.SALES).credit).toBe(1000);
    expect(line(e, ACCOUNT.TAX_PAYABLE).credit).toBe(150);
    expect(line(e, ACCOUNT.SHIPPING_INCOME).credit).toBe(50);
    expect(line(e, ACCOUNT.COGS).debit).toBe(600);
    expect(line(e, ACCOUNT.INVENTORY).credit).toBe(600);
    expect(sum(e.lines, 'debit')).toBe(sum(e.lines, 'credit'));
  });

  it('saleRefundEntry debits DAMAGED_LOSS (5150) for damaged returns alongside restocked inventory', () => {
    const e = rules.saleRefundEntry({
      number: 'RET-99',
      date: '2026-11-26',
      amount: 300,
      methodType: 'cash',
      cogsBack: 120,
      damagedCost: 500,
    });
    expect(line(e, ACCOUNT.SALES).debit).toBe(300);
    expect(line(e, ACCOUNT.CASH).credit).toBe(300);
    expect(line(e, ACCOUNT.INVENTORY).debit).toBe(120);
    expect(line(e, ACCOUNT.DAMAGED_LOSS).debit).toBe(500);
    expect(line(e, ACCOUNT.COGS).credit).toBe(620);
    expect(sum(e.lines, 'debit')).toBe(sum(e.lines, 'credit'));
  });

  it('expenseEntry allows custom accountUuid / accountCode override', () => {
    const e = rules.expenseEntry({
      number: 'EXP-9',
      date: '2026-11-26',
      amount: 450,
      methodType: 'bank_transfer',
      accountUuid: ACC_EXP_CUSTOM,
    });
    expect(e.lines[0]).toMatchObject({ accountUuid: ACC_EXP_CUSTOM, debit: 450, credit: 0 });
    expect(line(e, ACCOUNT.BANK)).toMatchObject({ credit: 450, debit: 0 });
    expect(sum(e.lines, 'debit')).toBe(sum(e.lines, 'credit'));
  });

  it('reversalEntry flips debit and credit on every line cleanly', () => {
    const rev = rules.reversalEntry({
      original: {
        entry_number: 'JE-202611-0005',
        description: 'বিক্রয়',
        lines: [
          { account_uuid: ACC_CASH, debit_amount: '500.00', credit_amount: '0.00', description: 'নগদ' },
          { account_uuid: ACC_SALES, debit_amount: '0.00', credit_amount: '500.00', description: 'বিক্রয়' },
        ],
      },
      date: '2026-11-26',
      reason: 'ভুল এন্ট্রি',
    });
    expect(rev.referenceType).toBe('reversal');
    expect(rev.referenceNumber).toBe('JE-202611-0005');
    expect(rev.description).toMatch(/ভুল এন্ট্রি/);
    expect(rev.lines).toEqual([
      { accountUuid: ACC_CASH, debit: 0, credit: 500, description: 'রিভার্স: নগদ' },
      { accountUuid: ACC_SALES, debit: 500, credit: 0, description: 'রিভার্স: বিক্রয়' },
    ]);
    expect(sum(rev.lines, 'debit')).toBe(sum(rev.lines, 'credit'));
  });
});

describe('Accounting Slice 5: Bookkeeper', () => {
  const makeClient = ({ costs = [], order = { payment_method: 'cash' }, customAccount = null } = {}) => fakeClient([
    [/^SELECT t\.plan_code, p\.code/, [{ plan_code: 'x', code: 'x', subscription_amount: '0', features: ['accounting'], limits: {} }]],
    [/^SELECT account_uuid, account_code, account_type FROM finance\.chart_of_accounts WHERE tenant_uuid=\$1 AND business_uuid=\$2 AND account_code = ANY/,
      (p) => p[2].map((code) => ({ account_uuid: ACC_ID(code), account_code: code, account_type: TYPES[code] }))],
    [/^SELECT account_uuid, account_code, account_type FROM finance\.chart_of_accounts WHERE tenant_uuid=\$1 AND business_uuid=\$2 AND is_active=true AND account_uuid = ANY/,
      () => (customAccount ? [customAccount] : [])],
    [/^SELECT product_uuid, cost_price FROM catalog\.products/, costs],
    [/^SELECT payment_method FROM sales\.orders/, [order]],
    [/^SELECT COUNT\(\*\) AS cnt FROM finance\.journal_entries/, [{ cnt: '10' }]],
    [/^INSERT INTO finance\.journal_entries/, (p) => [{ entry_uuid: ENTRY_REV, entry_number: p[2] }]],
    [/^SELECT COALESCE\(current_balance, 0\) AS balance FROM finance\.chart_of_accounts/, [{ balance: '0.00' }]],
  ]);

  it('recordSale splits tax_amount and shipping_cost into 2100 and 4100', async () => {
    const client = makeClient({ costs: [{ product_uuid: P1, cost_price: '400.00' }] });
    await Bookkeeper.recordSale(client, SCOPE_A, {
      order: {
        order_uuid: ENTRY_ORIG,
        order_number: 'POS-100',
        total_amount: '1200.00',
        tax_amount: '150.00',
        shipping_cost: '50.00',
        order_date: '2026-11-26',
      },
      items: [{ productId: P1, quantity: 1 }],
      paymentMethod: 'cash',
      userId: USER_A,
    });
    const lines = client.find(/^INSERT INTO finance\.journal_entry_lines/);
    const byAcc = Object.fromEntries(lines.map((l) => [l.params[1], [l.params[4], l.params[5]]]));
    expect(byAcc[ACC_ID(ACCOUNT.CASH)]).toEqual([1200, 0]);
    expect(byAcc[ACC_ID(ACCOUNT.SALES)]).toEqual([0, 1000]);
    expect(byAcc[ACC_ID(ACCOUNT.TAX_PAYABLE)]).toEqual([0, 150]);
    expect(byAcc[ACC_ID(ACCOUNT.SHIPPING_INCOME)]).toEqual([0, 50]);
  });

  it('recordSaleRefund writes damaged return loss to 5150 and credits COGS 5000', async () => {
    const client = makeClient({
      costs: [
        { product_uuid: P1, cost_price: '120.00' },
        { product_uuid: P2, cost_price: '500.00' },
      ],
    });
    await Bookkeeper.recordSaleRefund(client, SCOPE_A, {
      ret: { return_uuid: ENTRY_ORIG, return_number: 'RET-2', order_uuid: ENTRY_ORIG, refund_amount: '300.00' },
      items: [
        { product_uuid: P1, quantity: '1', condition: 'good' },
        { product_uuid: P2, quantity: '1', condition: 'damaged' },
      ],
      userId: USER_A,
    });
    const lines = client.find(/^INSERT INTO finance\.journal_entry_lines/);
    const byAcc = Object.fromEntries(lines.map((l) => [l.params[1], [l.params[4], l.params[5]]]));
    expect(byAcc[ACC_ID(ACCOUNT.INVENTORY)]).toEqual([120, 0]);
    expect(byAcc[ACC_ID(ACCOUNT.DAMAGED_LOSS)]).toEqual([500, 0]);
    expect(byAcc[ACC_ID(ACCOUNT.COGS)]).toEqual([0, 620]);
  });

  it('recordExpense debits per-category custom expense account_uuid when provided', async () => {
    const client = makeClient({
      customAccount: { account_uuid: ACC_EXP_CUSTOM, account_code: '5200', account_type: 'expense' },
    });
    await Bookkeeper.recordExpense(client, SCOPE_A, {
      expenseUuid: ENTRY_ORIG,
      number: 'EXP-22',
      amount: 350,
      method: 'cash',
      date: '2026-11-26',
      accountUuid: ACC_EXP_CUSTOM,
      userId: USER_A,
    });
    const lines = client.find(/^INSERT INTO finance\.journal_entry_lines/);
    const byAcc = Object.fromEntries(lines.map((l) => [l.params[1], [l.params[4], l.params[5]]]));
    expect(byAcc[ACC_EXP_CUSTOM]).toEqual([350, 0]);
    expect(byAcc[ACC_ID(ACCOUNT.CASH)]).toEqual([0, 350]);
  });
});

describe('Accounting Slice 5: Reversing Entries & Reverse API', () => {
  const app = createApp();

  beforeEach(() => pool.connect.mockReset());
  afterEach(() => jest.restoreAllMocks());

  it('reverseJournalEntry posts a balanced reversing journal entry and updates the ledger', async () => {
    const client = fakeClient([
      [/SELECT entry_uuid, entry_number, entry_date::text AS entry_date, description, reference_type, status[\s\S]*FROM finance\.journal_entries[\s\S]*FOR UPDATE/, [{
        entry_uuid: ENTRY_ORIG,
        entry_number: 'JE-202611-0003',
        entry_date: '2026-11-20',
        description: 'দোকান ভাড়া',
        reference_type: 'expense',
        status: 'posted',
      }]],
      [/SELECT 1 FROM finance\.journal_entries WHERE tenant_uuid=\$1 AND business_uuid=\$2 AND reference_type='reversal'/, []],
      [/SELECT jl\.account_uuid, jl\.debit_amount, jl\.credit_amount, jl\.description,\s+a\.account_type, a\.is_active/, [
        { account_uuid: ACC_CASH, debit_amount: '0.00', credit_amount: '500.00', description: 'নগদ', account_type: 'asset', is_active: true },
        { account_uuid: ACC_EXP_CUSTOM, debit_amount: '500.00', credit_amount: '0.00', description: 'ভাড়া', account_type: 'expense', is_active: true },
      ]],
      [/SELECT COUNT\(\*\) AS cnt FROM finance\.journal_entries/, [{ cnt: '3' }]],
      [/INSERT INTO finance\.journal_entries/, (p) => [{ entry_uuid: ENTRY_REV, entry_number: p[2], entry_date: p[3], status: 'posted', total_debit: p[8], total_credit: p[9] }]],
      [/SELECT COALESCE\(current_balance, 0\) AS balance FROM finance\.chart_of_accounts/, [{ balance: '500.00' }]],
    ]);
    pool.connect.mockResolvedValue(client);

    const rev = await AccountingModel.reverseJournalEntry(SCOPE_A, ENTRY_ORIG, { date: '2026-11-26', reason: 'ভুল হিসাব' }, USER_A);
    expect(rev.status).toBe('posted');
    expect(rev.entry_number).toMatch(/^JE-\d{6}-0004$/);
    const gl = client.find(/^INSERT INTO finance\.general_ledger/);
    expect(gl).toHaveLength(2);
    expect(client.sqls()).toContain('COMMIT');
  });

  it('refuses reversing a draft, already-reversed entry, or reversal entry with 409', async () => {
    const setup = (entry, existingRev = []) => {
      pool.connect.mockResolvedValue(fakeClient([
        [/SELECT entry_uuid, entry_number, entry_date::text AS entry_date, description, reference_type, status[\s\S]*FROM finance\.journal_entries[\s\S]*FOR UPDATE/, entry ? [entry] : []],
        [/SELECT 1 FROM finance\.journal_entries WHERE tenant_uuid=\$1 AND business_uuid=\$2 AND reference_type='reversal'/, existingRev],
      ]));
    };

    setup({ entry_uuid: ENTRY_ORIG, entry_date: '2026-11-20', status: 'draft' });
    await expect(AccountingModel.reverseJournalEntry(SCOPE_A, ENTRY_ORIG, { date: '2026-11-26' })).rejects.toMatchObject({ statusCode: 409 });

    setup({ entry_uuid: ENTRY_ORIG, entry_date: '2026-11-20', reference_type: 'reversal', status: 'posted' });
    await expect(AccountingModel.reverseJournalEntry(SCOPE_A, ENTRY_ORIG, { date: '2026-11-26' })).rejects.toMatchObject({ statusCode: 409 });

    setup({ entry_uuid: ENTRY_ORIG, entry_date: '2026-11-20', reference_type: 'expense', status: 'posted' }, [{ 1: 1 }]);
    await expect(AccountingModel.reverseJournalEntry(SCOPE_A, ENTRY_ORIG, { date: '2026-11-26' })).rejects.toMatchObject({ statusCode: 409 });
  });

  it('refuses reversal date earlier than original entry_date with 400', async () => {
    pool.connect.mockResolvedValue(fakeClient([
      [/SELECT entry_uuid, entry_number, entry_date::text AS entry_date, description, reference_type, status[\s\S]*FROM finance\.journal_entries[\s\S]*FOR UPDATE/, [{
        entry_uuid: ENTRY_ORIG,
        entry_number: 'JE-202611-0003',
        entry_date: '2026-11-20',
        description: 'test',
        reference_type: 'expense',
        status: 'posted',
      }]],
      [/SELECT 1 FROM finance\.journal_entries WHERE tenant_uuid=\$1 AND business_uuid=\$2 AND reference_type='reversal'/, []],
    ]));

    await expect(AccountingModel.reverseJournalEntry(SCOPE_A, ENTRY_ORIG, { date: '2026-11-19' }))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('POST /api/v1/finance/journal-entries/:entryUuid/reverse returns 201 for owner and 403 for cashier', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({
      code: 'byabshayi',
      features: ['accounting', 'finance'],
      limits: {},
    });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    jest.spyOn(AccountingModel, 'reverseJournalEntry').mockResolvedValue({
      entry_uuid: ENTRY_REV,
      entry_number: 'JE-202611-0004',
      status: 'posted',
    });

    const ok = await request(app)
      .post(`/api/v1/finance/journal-entries/${ENTRY_ORIG}/reverse`)
      .set(bearer(USER_A, 'grameen_business_tenant'))
      .set('X-Business-Id', BIZ_A)
      .send({ reason: 'সংশোধন' });

    expect(ok.status).toBe(201);
    expect(ok.body.data.entry_uuid).toBe(ENTRY_REV);

    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({
      member_uuid: 'm-1',
      tenant_uuid: TENANT_A,
      business_uuid: BIZ_A,
      role: 'cashier',
      status: 'active',
    });
    const denied = await request(app)
      .post(`/api/v1/finance/journal-entries/${ENTRY_ORIG}/reverse`)
      .set(bearer(USER_A, 'saas_user'))
      .send({});
    expect(denied.status).toBe(403);
  });

  it('createExpense rejects non-expense or foreign account_uuid with 400', async () => {
    pool.connect.mockResolvedValue(fakeClient([
      [/FROM finance\.expense_categories/, [{ 1: 1 }]],
      [/FROM inventory\.warehouses/, [{ 1: 1 }]],
      [/^SELECT account_type, is_active FROM finance\.chart_of_accounts WHERE tenant_uuid=\$1 AND business_uuid=\$2 AND account_uuid=\$3/, [{ account_type: 'asset', is_active: true }]],
    ]));

    await expect(AccountingModel.createExpense(SCOPE_A, { amount: 100, account_uuid: ACC_CASH }, USER_A))
      .rejects.toMatchObject({ statusCode: 400 });
  });
});

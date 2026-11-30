jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const paymentService = require('../src/services/paymentService');
const PaymentIntentModel = require('../src/models/PaymentIntentModel');
const PlanModel = require('../src/models/PlanModel');
const SubscriptionPlanModel = require('../src/models/SubscriptionPlanModel');
const SubscriptionLifecycleModel = require('../src/models/SubscriptionLifecycleModel');
const SubscriptionInvoiceModel = require('../src/models/SubscriptionInvoiceModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessModel = require('../src/models/BusinessModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const PaymentModel = require('../src/models/PaymentModel');
const MemberModel = require('../src/models/MemberModel');
const SafeQuery = require('../src/utils/safeQuery');
const { addDays, todayInDhaka } = require('../src/billing/billingRules');
const { bearer, TENANT_A, USER_A, USER_B } = require('./helpers/auth');

const TODAY = todayInDhaka();

const PLANS = {
  vendor_free: {
    code: 'vendor_free',
    name: 'গ্রামীণ ভেন্ডর',
    name_en: 'Grameen Vendor',
    subscription_amount: '0',
    annual_amount: '0',
    features: ['marketplace'],
    limits: { products: 100, users: 1 },
    is_active: true,
  },
  dokandar: {
    code: 'dokandar',
    name: 'দোকানদার',
    name_en: 'Dokandar',
    subscription_amount: '499.00',
    annual_amount: '4990.00',
    features: ['marketplace', 'pos', 'inventory', 'sales', 'khata'],
    limits: { products: 1500, users: 3 },
    is_active: true,
  },
  byabshayi: {
    code: 'byabshayi',
    name: 'ব্যবসায়ী',
    name_en: 'Byabshayi',
    subscription_amount: '1199.00',
    annual_amount: '11990.00',
    features: ['marketplace', 'pos', 'inventory', 'sales', 'khata', 'accounting'],
    limits: { products: null, users: 10 },
    is_active: true,
  },
  enterprise: {
    code: 'enterprise',
    name: 'এন্টারপ্রাইজ',
    name_en: 'Enterprise',
    subscription_amount: '2999.00',
    annual_amount: '29990.00',
    features: ['marketplace', 'pos', 'inventory', 'sales', 'khata', 'accounting', 'hr'],
    limits: { products: null, users: null },
    is_active: true,
  },
};

const owner = () => bearer(USER_A, 'grameen_business_tenant');
const staff = () => bearer(USER_B, 'customer');

let app;
let currentTenantRow;
let tenantPlanRow;
let txClient;

beforeEach(() => {
  app = createApp();
  txClient = { query: jest.fn().mockResolvedValue({ rows: [] }) };
  currentTenantRow = {
    tenant_uuid: TENANT_A,
    plan_code: 'vendor_free',
    plan_name: 'গ্রামীণ ভেন্ডর',
    plan_name_en: 'Grameen Vendor',
    plan_amount: '0',
    plan_annual_amount: '0',
    features: ['marketplace'],
    plan_uuid: '11111111-1111-4111-8111-111111111111',
    billing_period: 'monthly',
    subscription_status: 'active',
    subscription_amount: '0',
    subscription_currency_code: 'BDT',
    subscription_start_date: TODAY,
    subscription_end_date: null,
    trial_ends_at: null,
    trial_used_at: null,
    grace_ends_at: null,
  };
  tenantPlanRow = {
    ...PLANS.vendor_free,
    subscription_status: 'active',
    subscription_start_date: TODAY,
    subscription_end_date: null,
    billing_period: 'monthly',
    trial_ends_at: null,
    trial_used_at: null,
    grace_ends_at: null,
  };

  jest.spyOn(SafeQuery, 'transaction').mockImplementation(async (cb) => cb(txClient));
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockImplementation(async (id) => (id === USER_A ? TENANT_A : null));
  jest.spyOn(MemberModel, 'findActiveByUser').mockImplementation(async (id) =>
    (id === USER_B ? { member_uuid: 'mem-1', tenant_uuid: TENANT_A, role: 'manager', status: 'active' } : null));
  jest.spyOn(PlanModel, 'getByCode').mockImplementation(async (code) => PLANS[code] || null);
  jest.spyOn(SubscriptionPlanModel, 'getByCode').mockImplementation(async (code) => PLANS[code] || null);
  jest.spyOn(PlanModel, 'getForTenant').mockImplementation(async () => tenantPlanRow);
  jest.spyOn(PlanModel, 'getRequestedPlanCode').mockResolvedValue(null);
  jest.spyOn(PlanModel, 'countTenantProducts').mockResolvedValue(5);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  jest.spyOn(SubscriptionLifecycleModel, 'getCurrentForTenant').mockImplementation(async () => currentTenantRow);
  jest.spyOn(SubscriptionLifecycleModel, 'syncBillingPeriodAndGrace').mockResolvedValue({});
  jest.spyOn(SubscriptionLifecycleModel, 'startTrial').mockImplementation(async (tUuid, planCode) => ({
    tenant_uuid: tUuid,
    plan_code: planCode,
    subscription_status: 'trial',
    trial_ends_at: addDays(TODAY, 14),
    invoice: { invoice_number: 'INV-SUB-202611-0001' },
  }));
  jest.spyOn(SubscriptionLifecycleModel, 'applyCreditCoveredSwitch').mockImplementation(async (tUuid, planCode, period, quote) => ({
    tenant_uuid: tUuid,
    plan_code: planCode,
    billing_period: period,
    invoice: { invoice_number: 'INV-SUB-202611-0002', net_amount: quote.netPayable },
  }));
  jest.spyOn(SubscriptionInvoiceModel, 'create').mockResolvedValue({ invoice_number: 'INV-SUB-202611-0001' });
  jest.spyOn(SubscriptionInvoiceModel, 'listByTenant').mockResolvedValue([
    {
      invoice_uuid: 'inv-1',
      invoice_number: 'INV-SUB-202611-0001',
      plan_code: 'dokandar',
      billing_period: 'monthly',
      billing_action: 'activate',
      original_amount: '499.00',
      credit_amount: '0.00',
      net_amount: '499.00',
      currency_code: 'BDT',
      status: 'paid',
      period_start: TODAY,
      period_end: addDays(TODAY, 30),
      issued_at: '2026-11-25 10:00:00',
      paid_at: '2026-11-25 10:00:00',
    },
  ]);
  jest.spyOn(BusinessModel, 'updateSubscriptionPlan').mockResolvedValue({});
  jest.spyOn(PaymentIntentModel, 'create').mockImplementation(async (i) => ({ ...i }));
  jest.spyOn(paymentService, 'initiatePayment').mockImplementation(async ({ tranId }) => ({
    paymentUrl: 'https://pay.example/s',
    tranId,
  }));
});

afterEach(() => jest.restoreAllMocks());

describe('GET /api/v1/subscription/current', () => {
  it('returns lifecycle state, trial eligibility, and text dates from plan_code', async () => {
    currentTenantRow.plan_code = 'dokandar';
    currentTenantRow.plan_name = 'দোকানদার';
    currentTenantRow.plan_name_en = 'Dokandar';
    currentTenantRow.plan_amount = '499.00';
    currentTenantRow.subscription_amount = '499.00';
    currentTenantRow.subscription_end_date = addDays(TODAY, 10);
    currentTenantRow.grace_ends_at = addDays(TODAY, 17);

    const res = await request(app).get('/api/v1/subscription/current').set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      plan: 'dokandar',
      planCode: 'dokandar',
      plan_name: 'দোকানদার',
      billingPeriod: 'monthly',
      state: 'active',
      hasPaidAccess: true,
      trialEligible: false,
      daysLeft: 10,
      graceDaysLeft: 0,
      start_date: TODAY,
      end_date: addDays(TODAY, 10),
    });
  });

  it('reports trialEligible: true for vendor_free before any trial', async () => {
    const res = await request(app).get('/api/v1/subscription/current').set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      planCode: 'vendor_free',
      state: 'free',
      trialEligible: true,
    });
  });
});

describe('GET /api/v1/subscription/quote', () => {
  it('returns prorated unused-days credit quote when upgrading an active paid plan', async () => {
    currentTenantRow = {
      ...currentTenantRow,
      plan_code: 'dokandar',
      plan_amount: '499.00',
      plan_annual_amount: '4990.00',
      billing_period: 'monthly',
      subscription_status: 'active',
      subscription_end_date: addDays(TODAY, 15),
    };

    const res = await request(app)
      .get('/api/v1/subscription/quote?planCode=byabshayi&period=monthly')
      .set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      action: 'upgrade',
      planCode: 'byabshayi',
      period: 'monthly',
      originalAmount: 1199,
      creditAmount: 249.5,
      netPayable: 949.5,
      remainingDays: 15,
      instantSwitch: false,
    });
  });

  it('rejects missing or unknown planCode and invalid period', async () => {
    expect((await request(app).get('/api/v1/subscription/quote').set(owner())).status).toBe(400);
    expect((await request(app).get('/api/v1/subscription/quote?planCode=nope').set(owner())).status).toBe(404);
    expect((await request(app).get('/api/v1/subscription/quote?planCode=dokandar&period=weekly').set(owner())).status).toBe(400);
  });
});

describe('POST /api/v1/subscription/trial', () => {
  it('starts a 14-day trial for an eligible owner on vendor_free', async () => {
    const res = await request(app)
      .post('/api/v1/subscription/trial')
      .set(owner())
      .send({ planCode: 'dokandar' });
    expect(res.status).toBe(200);
    expect(SubscriptionLifecycleModel.startTrial).toHaveBeenCalledWith(TENANT_A, 'dokandar');
    expect(res.body.data).toMatchObject({ planCode: 'dokandar', status: 'trial' });
  });

  it('forbids staff members from starting a trial', async () => {
    const res = await request(app)
      .post('/api/v1/subscription/trial')
      .set(staff())
      .send({ planCode: 'dokandar' });
    expect(res.status).toBe(403);
    expect(SubscriptionLifecycleModel.startTrial).not.toHaveBeenCalled();
  });

  it('rejects free plan for trial', async () => {
    const res = await request(app)
      .post('/api/v1/subscription/trial')
      .set(owner())
      .send({ planCode: 'vendor_free' });
    expect(res.status).toBe(400);
  });

  it('returns 409 if trial was already used or tenant is already on a paid plan', async () => {
    currentTenantRow.trial_used_at = '2026-10-01T00:00:00Z';
    const res = await request(app)
      .post('/api/v1/subscription/trial')
      .set(owner())
      .send({ planCode: 'dokandar' });
    expect(res.status).toBe(409);

    currentTenantRow.trial_used_at = null;
    currentTenantRow.plan_code = 'dokandar';
    currentTenantRow.plan_amount = '499.00';
    const res2 = await request(app)
      .post('/api/v1/subscription/trial')
      .set(owner())
      .send({ planCode: 'byabshayi' });
    expect(res2.status).toBe(409);
  });
});

describe('GET /api/v1/subscription/invoices & invoice numbering', () => {
  it('lists invoices for the owner and forbids staff', async () => {
    const res = await request(app).get('/api/v1/subscription/invoices').set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].invoice_number).toBe('INV-SUB-202611-0001');

    const staffRes = await request(app).get('/api/v1/subscription/invoices').set(staff());
    expect(staffRes.status).toBe(403);
  });

  it('SubscriptionInvoiceModel.create locks globally per month under pg_advisory_xact_lock', async () => {
    SubscriptionInvoiceModel.create.mockRestore();
    const lockQuery = jest.fn()
      .mockResolvedValueOnce({ rows: [] }) // pg_advisory_xact_lock
      .mockResolvedValueOnce({ rows: [{ count: 0 }] }) // count existing
      .mockResolvedValueOnce({ rows: [{ invoice_number: 'INV-SUB-202611-0001', tenant_uuid: TENANT_A }] });

    const created = await SubscriptionInvoiceModel.create({
      tenantUuid: TENANT_A,
      planCode: 'dokandar',
      billingPeriod: 'monthly',
      billingAction: 'activate',
      originalAmount: 499,
      creditAmount: 0,
      netAmount: 499,
      periodStart: '2026-11-25',
      periodEnd: '2026-12-25',
      today: '2026-11-25',
    }, { query: lockQuery });

    expect(lockQuery.mock.calls[0][0]).toMatch(/pg_advisory_xact_lock/);
    expect(lockQuery.mock.calls[0][1]).toEqual(['core.subscription_invoices:202611']);
    expect(created.invoice_number).toBe('INV-SUB-202611-0001');
  });
});

describe('Credit deduction during payment & upgrade', () => {
  it('POST /api/v1/payment/initiate deducts unused-days credit on upgrade', async () => {
    currentTenantRow = {
      ...currentTenantRow,
      plan_code: 'dokandar',
      plan_amount: '499.00',
      plan_annual_amount: '4990.00',
      billing_period: 'monthly',
      subscription_status: 'active',
      subscription_end_date: addDays(TODAY, 15),
    };

    const res = await request(app)
      .post('/api/v1/payment/initiate')
      .set(owner())
      .send({ planCode: 'byabshayi', period: 'monthly' });
    expect(res.status).toBe(200);
    expect(PaymentIntentModel.create).toHaveBeenCalledWith(expect.objectContaining({
      planCode: 'byabshayi',
      originalAmount: 1199,
      creditAmount: 249.5,
      amount: 949.5,
      billingAction: 'upgrade',
    }));
    expect(paymentService.initiatePayment).toHaveBeenCalledWith(expect.objectContaining({ amount: 949.5 }));
  });

  it('POST /api/v1/payment/initiate refuses 0-payable credit-covered switch cleanly', async () => {
    currentTenantRow = {
      ...currentTenantRow,
      plan_code: 'enterprise',
      plan_amount: '2999.00',
      plan_annual_amount: '29990.00',
      billing_period: 'annual',
      subscription_status: 'active',
      subscription_end_date: addDays(TODAY, 200),
    };

    const res = await request(app)
      .post('/api/v1/payment/initiate')
      .set(owner())
      .send({ planCode: 'dokandar', period: 'monthly' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CREDIT_COVERS_PLAN');
    expect(paymentService.initiatePayment).not.toHaveBeenCalled();
  });

  it('POST /api/v1/subscription/upgrade completes instant switch when unused credit covers full plan', async () => {
    currentTenantRow = {
      ...currentTenantRow,
      plan_code: 'enterprise',
      plan_amount: '2999.00',
      plan_annual_amount: '29990.00',
      billing_period: 'annual',
      subscription_status: 'active',
      subscription_end_date: addDays(TODAY, 200),
    };

    const res = await request(app)
      .post('/api/v1/subscription/upgrade')
      .set(owner())
      .send({ planId: 'dokandar', period: 'monthly' });
    expect(res.status).toBe(200);
    expect(SubscriptionLifecycleModel.applyCreditCoveredSwitch).toHaveBeenCalledWith(
      TENANT_A,
      'dokandar',
      'monthly',
      expect.objectContaining({ creditAmount: 499, netPayable: 0, instantSwitch: true }),
    );
  });

  it('IPN creates subscription invoice and syncs grace/period inside transaction', async () => {
    jest.spyOn(PaymentIntentModel, 'findByTranId').mockResolvedValue({
      tran_id: 'GB-CRED-1',
      tenant_uuid: TENANT_A,
      user_id: USER_A,
      plan_code: 'byabshayi',
      amount: '949.50',
      original_amount: '1199.00',
      credit_amount: '249.50',
      billing_action: 'upgrade',
      currency_code: 'BDT',
      status: 'pending',
      billing_period: 'monthly',
    });
    jest.spyOn(PaymentIntentModel, 'markPaid').mockResolvedValue({ status: 'paid' });
    jest.spyOn(paymentService, 'verifyPayment').mockResolvedValue({
      verified: true,
      data: { tranId: 'GB-CRED-1', amount: 949.5, currency: 'BDT', status: 'VALID', valId: 'V9' },
    });
    jest.spyOn(PaymentModel, 'ensurePaymentMethod').mockResolvedValue();
    jest.spyOn(PaymentModel, 'getPaymentMethodUuid').mockResolvedValue('pm-1');
    jest.spyOn(PaymentModel, 'createPayment').mockResolvedValue({});

    const res = await request(app)
      .post('/api/v1/payment/ipn')
      .type('form')
      .send({ tran_id: 'GB-CRED-1', val_id: 'V9' });
    expect(res.text).toBe('SUCCESS');
    expect(SubscriptionLifecycleModel.syncBillingPeriodAndGrace).toHaveBeenCalledWith(TENANT_A, 'monthly', txClient);
    expect(SubscriptionInvoiceModel.create).toHaveBeenCalledWith(expect.objectContaining({
      tenantUuid: TENANT_A,
      tranId: 'GB-CRED-1',
      planCode: 'byabshayi',
      billingPeriod: 'monthly',
      billingAction: 'upgrade',
      originalAmount: 1199,
      creditAmount: 249.5,
      netAmount: 949.5,
    }), txClient);
  });
});

describe('Entitlements lifecycle enforcement (grace, expired, no plan)', () => {
  it('keeps paid features during grace period and exposes billing metadata', async () => {
    tenantPlanRow = {
      ...PLANS.dokandar,
      subscription_status: 'active',
      subscription_end_date: addDays(TODAY, -3),
      grace_ends_at: addDays(TODAY, 4),
      billing_period: 'monthly',
    };
    const entRes = await request(app).get('/api/v1/me/entitlements').set(owner());
    expect(entRes.status).toBe(200);
    expect(entRes.body.data.billing).toMatchObject({ state: 'grace', graceDaysLeft: 4, hasPaidAccess: true });
    expect(entRes.body.data.features).toContain('pos');

    const posRes = await request(app).get('/api/v1/pos/products').set(owner());
    expect(posRes.body.code).not.toBe('PLAN_FEATURE_REQUIRED');
  });

  it('restricts expired paid subscription to free features and blocks POS', async () => {
    tenantPlanRow = {
      ...PLANS.dokandar,
      subscription_status: 'active',
      subscription_end_date: addDays(TODAY, -15),
      grace_ends_at: addDays(TODAY, -8),
      billing_period: 'monthly',
    };
    const entRes = await request(app).get('/api/v1/me/entitlements').set(owner());
    expect(entRes.status).toBe(200);
    expect(entRes.body.data.billing).toMatchObject({ state: 'expired', hasPaidAccess: false });
    expect(entRes.body.data.features).toEqual(['marketplace']);

    const posRes = await request(app).get('/api/v1/pos/products').set(owner());
    expect(posRes.status).toBe(403);
    expect(posRes.body.code).toBe('PLAN_FEATURE_REQUIRED');
  });

  it('holds a tenant with no plan row to the free plan', async () => {
    tenantPlanRow = null;
    const entRes = await request(app).get('/api/v1/me/entitlements').set(owner());
    expect(entRes.status).toBe(200);
    expect(entRes.body.data).not.toHaveProperty('legacy');
    expect(entRes.body.data.features).toEqual(['marketplace']);
    expect(entRes.body.data.billing.state).toBe('free');
  });
});

jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const paymentService = require('../src/services/paymentService');
const PaymentIntentModel = require('../src/models/PaymentIntentModel');
const SubscriptionPlanModel = require('../src/models/SubscriptionPlanModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessModel = require('../src/models/BusinessModel');
const PaymentModel = require('../src/models/PaymentModel');
const SubscriptionLifecycleModel = require('../src/models/SubscriptionLifecycleModel');
const SubscriptionInvoiceModel = require('../src/models/SubscriptionInvoiceModel');
const SafeQuery = require('../src/utils/safeQuery');
const { bearer, TENANT_A, TENANT_B, USER_A, USER_B } = require('./helpers/auth');

const PLAN = { code: 'big_business', name: 'Byabshayi', subscription_amount: '1199.00', annual_amount: '11990.00', subscription_currency_code: 'BDT', is_active: true };
const INTENT = { tran_id: 'GB-T1', tenant_uuid: TENANT_A, user_id: USER_A, plan_code: 'big_business', amount: '1199.00', currency_code: 'BDT', status: 'pending', billing_period: 'monthly' };

let app;
let gateway;
let txClient;
beforeEach(() => {
  app = createApp();
  txClient = { query: jest.fn().mockResolvedValue({ rows: [] }) };
  jest.spyOn(SafeQuery, 'transaction').mockImplementation(async (callback) => callback(txClient));
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockImplementation(async (id) =>
    ({ [USER_A]: TENANT_A, [USER_B]: TENANT_B }[id] || null));
  jest.spyOn(SubscriptionPlanModel, 'getByCode').mockImplementation(async (code) => {
    if (code === 'big_business') return PLAN;
    if (code === 'free_plan') return { ...PLAN, code, subscription_amount: '0' };
    if (code === 'old_plan') return { ...PLAN, code, is_active: false };
    return null;
  });
  jest.spyOn(PaymentIntentModel, 'create').mockImplementation(async (i) => ({ ...i }));
  jest.spyOn(PaymentIntentModel, 'findByTranId').mockResolvedValue(INTENT);
  jest.spyOn(PaymentIntentModel, 'markPaid').mockResolvedValue({ ...INTENT, status: 'paid' });
  gateway = {
    initiate: jest.spyOn(paymentService, 'initiatePayment').mockImplementation(async ({ tranId }) =>
      ({ paymentUrl: 'https://pay.example/s', tranId })),
    verify: jest.spyOn(paymentService, 'verifyPayment').mockResolvedValue({
      verified: true, data: { tranId: 'GB-T1', amount: 1199, currency: 'BDT', status: 'VALID', valId: 'V1' },
    }),
  };
  jest.spyOn(BusinessModel, 'updateSubscriptionPlan').mockResolvedValue({});
  jest.spyOn(SubscriptionLifecycleModel, 'getCurrentForTenant').mockResolvedValue(null);
  jest.spyOn(SubscriptionLifecycleModel, 'syncBillingPeriodAndGrace').mockResolvedValue({});
  jest.spyOn(SubscriptionInvoiceModel, 'create').mockResolvedValue({ invoice_number: 'INV-SUB-202611-0001' });
  jest.spyOn(PaymentModel, 'ensurePaymentMethod').mockResolvedValue();
  jest.spyOn(PaymentModel, 'getPaymentMethodUuid').mockResolvedValue('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
  jest.spyOn(PaymentModel, 'createPayment').mockResolvedValue({});
});
afterEach(() => jest.restoreAllMocks());

describe('POST /api/v1/payment/initiate', () => {
  const initiate = (body, auth = bearer(USER_A, 'grameen_bazaar_vendor')) =>
    request(app).post('/api/v1/payment/initiate').set(auth).send(body);

  it('requires login', async () => {
    const res = await request(app).post('/api/v1/payment/initiate').send({ planCode: 'big_business' });
    expect(res.status).toBe(401);
    expect(gateway.initiate).not.toHaveBeenCalled();
  });

  it("charges the plan's database price and the caller's own tenant, ignoring amount and tenant in the body", async () => {
    const res = await initiate({ planCode: 'big_business', amount: 1, tenant_uuid: TENANT_B, registrationData: { tenant: { tenant_uuid: TENANT_B } } });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ paymentUrl: 'https://pay.example/s', tranId: expect.stringMatching(/^GB-/) });
    expect(PaymentIntentModel.create).toHaveBeenCalledWith(expect.objectContaining({
      tenantUuid: TENANT_A, userId: USER_A, planCode: 'big_business', amount: 1199, currency: 'BDT',
    }));
    expect(gateway.initiate).toHaveBeenCalledWith(expect.objectContaining({ amount: 1199 }));
    const intent = PaymentIntentModel.create.mock.calls[0][0];
    expect(gateway.initiate.mock.calls[0][0].tranId).toBe(intent.tranId);
  });

  it('defaults to monthly', async () => {
    await initiate({ planCode: 'big_business' });
    expect(PaymentIntentModel.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 1199, billingPeriod: 'monthly' }));
  });

  it('charges the yearly price when the yearly period is chosen', async () => {
    const res = await initiate({ planCode: 'big_business', period: 'annual' });
    expect(res.status).toBe(200);
    expect(PaymentIntentModel.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 11990, billingPeriod: 'annual' }));
    expect(gateway.initiate).toHaveBeenCalledWith(expect.objectContaining({ amount: 11990 }));
  });

  it('refuses yearly for a plan without a yearly price', async () => {
    SubscriptionPlanModel.getByCode.mockResolvedValue({ ...PLAN, annual_amount: '0' });
    const res = await initiate({ planCode: 'big_business', period: 'annual' });
    expect(res.status).toBe(400);
    expect(PaymentIntentModel.create).not.toHaveBeenCalled();
    expect(gateway.initiate).not.toHaveBeenCalled();
  });

  it('rejects an unknown period', async () => {
    const res = await initiate({ planCode: 'big_business', period: 'weekly' });
    expect(res.status).toBe(400);
    expect(gateway.initiate).not.toHaveBeenCalled();
  });

  it('accepts the older planId field name', async () => {
    const res = await initiate({ planId: 'big_business' });
    expect(res.status).toBe(200);
  });

  it.each([
    [{}, 400],
    [{ planCode: 'nope' }, 404],
    [{ planCode: 'old_plan' }, 404],
    [{ planCode: 'free_plan' }, 400],
  ])('rejects %j with %i and starts no payment', async (body, status) => {
    const res = await initiate(body);
    expect(res.status).toBe(status);
    expect(gateway.initiate).not.toHaveBeenCalled();
    expect(PaymentIntentModel.create).not.toHaveBeenCalled();
  });

  it('asks a user without a business to set one up first', async () => {
    const res = await initiate({ planCode: 'big_business' }, bearer('33333333-3333-4333-8333-333333333333', 'customer'));
    expect(res.status).toBe(409);
    expect(gateway.initiate).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/payment/ipn', () => {
  const ipn = (body) => request(app).post('/api/v1/payment/ipn').type('form').send(body);
  const forged = { tran_id: 'GB-T1', val_id: 'V1', amount: '1199.00', value_a: TENANT_B, value_b: 'enterprise' };

  it('activates the plan stored on the intent, for the tenant stored on the intent', async () => {
    const res = await ipn(forged);
    expect(res.text).toBe('SUCCESS');
    expect(PaymentIntentModel.markPaid).toHaveBeenCalledWith('GB-T1', 'V1', txClient);
    expect(BusinessModel.updateSubscriptionPlan).toHaveBeenCalledWith(TENANT_A, 'big_business', 'monthly', txClient);
    expect(PaymentModel.createPayment).toHaveBeenCalledWith(expect.objectContaining({
      tenantUuid: TENANT_A, amount: 1199, transactionId: 'GB-T1',
    }), txClient);
  });

  it.each([
    ['the gateway does not validate it', () => gateway.verify.mockResolvedValue({ verified: false })],
    ['the validated transaction is a different one', () => gateway.verify.mockResolvedValue({ verified: true, data: { tranId: 'OTHER', amount: 1199, currency: 'BDT' } })],
    ['the validated amount is lower than the plan price', () => gateway.verify.mockResolvedValue({ verified: true, data: { tranId: 'GB-T1', amount: 10, currency: 'BDT' } })],
    ['the currency is not BDT', () => gateway.verify.mockResolvedValue({ verified: true, data: { tranId: 'GB-T1', amount: 1199, currency: 'USD' } })],
    ['we never started that transaction', () => PaymentIntentModel.findByTranId.mockResolvedValue(null)],
    ['the intent was already paid (duplicate IPN)', () => PaymentIntentModel.markPaid.mockResolvedValue(null)],
  ])('changes nothing when %s', async (_, arrange) => {
    arrange();
    const res = await ipn(forged);
    expect(res.status).toBe(200);
    expect(res.text).toBe('FAILED');
    expect(BusinessModel.updateSubscriptionPlan).not.toHaveBeenCalled();
    expect(PaymentModel.createPayment).not.toHaveBeenCalled();
  });

  it('marks paid, switches the plan and records the payment in one transaction', async () => {
    await ipn(forged);
    const client = SafeQuery.transaction.mock.results[0] && txClient;
    expect(client).toBeTruthy();
    expect(PaymentIntentModel.markPaid).toHaveBeenCalledWith('GB-T1', 'V1', txClient);
    expect(BusinessModel.updateSubscriptionPlan).toHaveBeenCalledWith(TENANT_A, 'big_business', 'monthly', txClient);
    expect(PaymentModel.createPayment).toHaveBeenCalledWith(expect.any(Object), txClient);
  });

  it('a failed plan switch is not acknowledged, so the gateway retries and the intent stays payable', async () => {
    BusinessModel.updateSubscriptionPlan.mockRejectedValue(new Error('plan retired'));
    const res = await ipn(forged);
    expect(res.text).toBe('FAILED');
    expect(SafeQuery.transaction).toHaveBeenCalledTimes(1); // rolled back by SafeQuery.transaction on throw
    expect(PaymentModel.createPayment).not.toHaveBeenCalled();
  });

  it('runs a yearly payment for a year', async () => {
    PaymentIntentModel.findByTranId.mockResolvedValue({ ...INTENT, billing_period: 'annual' });
    await ipn(forged);
    expect(BusinessModel.updateSubscriptionPlan).toHaveBeenCalledWith(TENANT_A, 'big_business', 'annual', txClient);
  });

  it('does not mark the intent paid when the amount does not match', async () => {
    gateway.verify.mockResolvedValue({ verified: true, data: { tranId: 'GB-T1', amount: 10, currency: 'BDT' } });
    await ipn(forged);
    expect(PaymentIntentModel.markPaid).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/payment/return/* (browser sent back by the gateway, no login)', () => {
  const back = (outcome, body) => request(app).post(`/api/v1/payment/return/${outcome}`).type('form').send(body);
  const RESULT = '/business/dashboard/payment/result';

  it('success return verifies, applies the plan once and redirects to the result page', async () => {
    const res = await back('success', { tran_id: 'GB-T1', val_id: 'V1', amount: '1', value_a: TENANT_B });
    expect(res.status).toBe(303);
    expect(res.headers.location).toMatch(new RegExp(`${RESULT}\\?tran_id=GB-T1$`));
    expect(gateway.verify).toHaveBeenCalledWith({ val_id: 'V1' });
    expect(BusinessModel.updateSubscriptionPlan).toHaveBeenCalledTimes(1);
    expect(BusinessModel.updateSubscriptionPlan).toHaveBeenCalledWith(TENANT_A, 'big_business', 'monthly', txClient);
  });

  it('the IPN after the success return does nothing more', async () => {
    PaymentIntentModel.markPaid.mockResolvedValueOnce({ ...INTENT, status: 'paid' }).mockResolvedValueOnce(null);
    await back('success', { tran_id: 'GB-T1', val_id: 'V1' });
    await request(app).post('/api/v1/payment/ipn').type('form').send({ tran_id: 'GB-T1', val_id: 'V1' });
    expect(BusinessModel.updateSubscriptionPlan).toHaveBeenCalledTimes(1);
    expect(PaymentModel.createPayment).toHaveBeenCalledTimes(1);
  });

  it('does not apply when the verified transaction is a different one', async () => {
    gateway.verify.mockResolvedValue({ verified: true, data: { tranId: 'GB-OTHER', amount: 1199, currency: 'BDT', valId: 'V1' } });
    const res = await back('success', { tran_id: 'GB-T1', val_id: 'V1' });
    expect(res.status).toBe(303);
    expect(PaymentIntentModel.markPaid).not.toHaveBeenCalled();
  });

  it('does not apply for an unknown transaction', async () => {
    PaymentIntentModel.findByTranId.mockResolvedValue(null);
    const res = await back('success', { tran_id: 'GB-T1', val_id: 'V1' });
    expect(res.status).toBe(303);
    expect(PaymentIntentModel.markPaid).not.toHaveBeenCalled();
  });

  it('gateway errors still redirect', async () => {
    gateway.verify.mockRejectedValue(new Error('timeout'));
    const res = await back('success', { tran_id: 'GB-T1', val_id: 'V1' });
    expect(res.status).toBe(303);
    expect(res.headers.location).toMatch(new RegExp(`${RESULT}\\?tran_id=GB-T1$`));
    expect(BusinessModel.updateSubscriptionPlan).not.toHaveBeenCalled();
  });

  it.each(['fail', 'cancel'])('%s changes nothing and tells the result page why', async (outcome) => {
    const res = await back(outcome, { tran_id: 'GB-T1', val_id: 'V1' });
    expect(res.status).toBe(303);
    expect(res.headers.location).toMatch(new RegExp(`${RESULT}\\?tran_id=GB-T1&outcome=${outcome}$`));
    expect(gateway.verify).not.toHaveBeenCalled();
    expect(PaymentIntentModel.markPaid).not.toHaveBeenCalled();
  });

  it.each([
    ['https://sandbox.sslcommerz.com'],
    ['null'],
  ])('works when the browser comes from the gateway (Origin %s), not blocked by CORS', async (origin) => {
    const res = await request(app).post('/api/v1/payment/return/success').set('Origin', origin).type('form').send({ tran_id: 'GB-T1', val_id: 'V1' });
    expect(res.status).toBe(303);
    expect(BusinessModel.updateSubscriptionPlan).toHaveBeenCalledTimes(1);
    const cancel = await request(app).post('/api/v1/payment/return/cancel').set('Origin', origin).type('form').send({ tran_id: 'GB-T1' });
    expect(cancel.status).toBe(303);
    const ipn = await request(app).post('/api/v1/payment/ipn').set('Origin', origin).type('form').send({ tran_id: 'GB-T1', val_id: 'V1' });
    expect(ipn.status).toBe(200);
  });

  it('CORS still guards the rest of the API', async () => {
    const res = await request(app).get('/api/v1/plans').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('a missing or odd transaction id still lands on the result page, without it', async () => {
    const res = await back('success', { val_id: 'V1' });
    expect(res.status).toBe(303);
    expect(res.headers.location).toMatch(new RegExp(`${RESULT}$`));
    expect(gateway.verify).not.toHaveBeenCalled();
    const long = await back('cancel', { tran_id: 'x'.repeat(200) });
    expect(long.headers.location).toMatch(new RegExp(`${RESULT}\\?outcome=cancel$`));
  });
});

describe('GET /api/v1/payment/success', () => {
  it('requires login', async () => {
    const res = await request(app).get('/api/v1/payment/success?tran_id=GB-T1');
    expect(res.status).toBe(401);
  });

  it('shows the payment status to the tenant that started it', async () => {
    PaymentIntentModel.findByTranId.mockResolvedValue({ ...INTENT, status: 'paid' });
    const res = await request(app).get('/api/v1/payment/success?tran_id=GB-T1').set(bearer(USER_A, 'grameen_bazaar_vendor'));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ tranId: 'GB-T1', status: 'paid', planCode: 'big_business', billingPeriod: 'monthly' });
  });

  it("hides another tenant's payment", async () => {
    const res = await request(app).get('/api/v1/payment/success?tran_id=GB-T1').set(bearer(USER_B, 'grameen_bazaar_vendor'));
    expect(res.status).toBe(404);
  });
});

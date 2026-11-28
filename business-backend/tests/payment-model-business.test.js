/**
 * Phase 1: finance.payments and finance.payment_methods are per business (migration 009 makes
 * business_uuid NOT NULL). A plan-upgrade payment is the tenant paying the platform, so it is
 * recorded under the tenant's primary business; without that the upgrade would fail on a real DB.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const PaymentModel = require('../src/models/PaymentModel');
const { fakeClient } = require('./helpers/fakeClient');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PRIMARY = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
const PM = '77777777-0000-4000-8000-000000000001';

const client = (primary = PRIMARY) => fakeClient([
  [/FROM business\.businesses/, primary ? [{ business_uuid: primary }] : []],
  [/^SELECT payment_method_uuid FROM finance\.payment_methods/, [{ payment_method_uuid: PM }]],
  [/^INSERT INTO finance\.payments/, [{ payment_uuid: 'p-1' }]],
  [/^INSERT INTO finance\.payment_methods/, []],
]);

describe('PaymentModel is per business', () => {
  beforeEach(() => pool.query.mockReset());

  it('creates the gateway payment method for the primary business only', async () => {
    const c = client();
    await PaymentModel.ensurePaymentMethod(T, c);
    const [insert] = c.find(/^INSERT INTO finance\.payment_methods/);
    expect(insert.sql).toMatch(/business_uuid/);
    expect(insert.sql).toMatch(/WHERE tenant_uuid = \$1 AND business_uuid = \$2 AND type = 'mobile_banking'/);
    expect(insert.params).toEqual([T, PRIMARY]);
  });

  it('finds the payment method of that business', async () => {
    const c = client();
    expect(await PaymentModel.getPaymentMethodUuid(T, c)).toBe(PM);
    const [select] = c.find(/^SELECT payment_method_uuid/);
    expect(select.sql).toMatch(/business_uuid = \$2/);
    expect(select.params).toEqual([T, PRIMARY]);
  });

  it('records the subscription payment under the primary business', async () => {
    const c = client();
    await PaymentModel.createPayment({ tenantUuid: T, paymentNumber: 'PAY-1', referenceUuid: T, amount: 499, transactionId: 'tx-1', paymentMethodUuid: PM }, c);
    const [insert] = c.find(/^INSERT INTO finance\.payments/);
    expect(insert.sql).toMatch(/business_uuid/);
    expect(insert.params).toContain(PRIMARY);
    expect(insert.params[0]).toBe(T);
  });

  it('the primary business is the first active one, primary first', async () => {
    const c = client();
    await PaymentModel.getPaymentMethodUuid(T, c);
    const [lookup] = c.find(/FROM business\.businesses/);
    expect(lookup.sql).toMatch(/is_active = true/);
    expect(lookup.sql).toMatch(/ORDER BY is_primary DESC, created_at ASC/);
  });

  it('a tenant with no active business cannot be charged into the books: a clear 400, nothing written', async () => {
    const c = client(null);
    await expect(PaymentModel.createPayment({ tenantUuid: T, paymentNumber: 'PAY-1', referenceUuid: T, amount: 499, transactionId: 'tx', paymentMethodUuid: PM }, c))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(c.find(/^INSERT INTO finance\.payments/)).toHaveLength(0);
  });
});

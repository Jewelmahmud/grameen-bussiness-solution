jest.mock('../src/config/database', () => require('./helpers/noDb'));

const SafeQuery = require('../src/utils/safeQuery');
const PaymentIntentModel = require('../src/models/PaymentIntentModel');

const TENANT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER = '11111111-1111-4111-8111-111111111111';

afterEach(() => jest.restoreAllMocks());

describe('PaymentIntentModel.create', () => {
  it('stores a pending intent with the server-side amount', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ tran_id: 'T1' }] });
    await PaymentIntentModel.create({
      tranId: 'T1', tenantUuid: TENANT, userId: USER, planCode: 'dokandar', amount: 499, currency: 'BDT',
    });
    const [sql, params] = exec.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO core\.subscription_payment_intents/);
    expect(params).toEqual(['T1', TENANT, USER, 'dokandar', 499, 'BDT', 'monthly']);
  });

  it('stores the billing period', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ tran_id: 'T1' }] });
    await PaymentIntentModel.create({
      tranId: 'T1', tenantUuid: TENANT, userId: USER, planCode: 'dokandar', amount: 4990, currency: 'BDT', billingPeriod: 'annual',
    });
    const [sql, params] = exec.mock.calls[0];
    expect(sql).toMatch(/billing_period/);
    expect(params[6]).toBe('annual');
  });

  it('rejects an unknown billing period', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute');
    await expect(PaymentIntentModel.create({
      tranId: 'T1', tenantUuid: TENANT, userId: USER, planCode: 'dokandar', amount: 499, billingPeriod: 'weekly',
    })).rejects.toThrow(/period/i);
    expect(exec).not.toHaveBeenCalled();
  });

  it.each([
    [{ tenantUuid: 'bad' }],
    [{ userId: 'bad' }],
    [{ amount: 0 }],
    [{ amount: -1 }],
    [{ tranId: '' }],
  ])('rejects invalid input %j', async (override) => {
    const exec = jest.spyOn(SafeQuery, 'execute');
    await expect(PaymentIntentModel.create({
      tranId: 'T1', tenantUuid: TENANT, userId: USER, planCode: 'dokandar', amount: 499, currency: 'BDT', ...override,
    })).rejects.toThrow();
    expect(exec).not.toHaveBeenCalled();
  });
});

describe('PaymentIntentModel.findByTranId', () => {
  it('returns the intent or null', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValueOnce({ rows: [{ tran_id: 'T1' }] }).mockResolvedValueOnce({ rows: [] });
    await expect(PaymentIntentModel.findByTranId('T1')).resolves.toEqual({ tran_id: 'T1' });
    await expect(PaymentIntentModel.findByTranId('T2')).resolves.toBeNull();
  });
});

describe('PaymentIntentModel.markPaid', () => {
  it('runs inside a given transaction client', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute');
    const client = { query: jest.fn().mockResolvedValue({ rows: [{ tran_id: 'T1', status: 'paid' }] }) };
    await expect(PaymentIntentModel.markPaid('T1', 'VAL1', client)).resolves.toEqual({ tran_id: 'T1', status: 'paid' });
    expect(client.query).toHaveBeenCalledTimes(1);
    expect(exec).not.toHaveBeenCalled();
  });

  it('only flips a pending intent, atomically, and returns it', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ tran_id: 'T1', status: 'paid' }] });
    await expect(PaymentIntentModel.markPaid('T1', 'VAL1')).resolves.toEqual({ tran_id: 'T1', status: 'paid' });
    const [sql, params] = exec.mock.calls[0];
    expect(sql).toMatch(/UPDATE core\.subscription_payment_intents/);
    expect(sql).toMatch(/status = 'pending'/);
    expect(sql).toMatch(/RETURNING/);
    expect(params).toEqual(['T1', 'VAL1']);
  });

  it('returns null when the intent was already paid (duplicate IPN)', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    await expect(PaymentIntentModel.markPaid('T1', 'VAL1')).resolves.toBeNull();
  });
});

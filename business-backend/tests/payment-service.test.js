const axios = require('axios');
const paymentService = require('../src/services/paymentService');

beforeEach(() => {
  paymentService.storeId = 'store';
  paymentService.storePassword = 'pass';
});
afterEach(() => jest.restoreAllMocks());

describe('paymentService.verifyPayment', () => {
  it('returns the transaction details from the gateway validation response, not from the IPN', async () => {
    const get = jest.spyOn(axios, 'get').mockResolvedValue({
      data: { status: 'VALID', tran_id: 'T1', amount: '499.00', currency: 'BDT', val_id: 'V1' },
    });
    const result = await paymentService.verifyPayment({ val_id: 'V1', tran_id: 'FORGED', amount: '1' });
    expect(get.mock.calls[0][1].params).toMatchObject({ val_id: 'V1', store_id: 'store', store_passwd: 'pass' });
    expect(result).toEqual({
      verified: true,
      data: { tranId: 'T1', amount: 499, currency: 'BDT', status: 'VALID', valId: 'V1' },
    });
  });

  it.each(['INVALID_TRANSACTION', 'FAILED', undefined])('is not verified when the gateway says %s', async (status) => {
    jest.spyOn(axios, 'get').mockResolvedValue({ data: { status, tran_id: 'T1', amount: '499' } });
    await expect(paymentService.verifyPayment({ val_id: 'V1' })).resolves.toMatchObject({ verified: false });
  });

  it('is not verified when the gateway sends no body', async () => {
    jest.spyOn(axios, 'get').mockResolvedValue({});
    await expect(paymentService.verifyPayment({ val_id: 'V1' })).resolves.toMatchObject({ verified: false });
  });

  it('does not call the gateway without a val_id', async () => {
    const get = jest.spyOn(axios, 'get');
    await expect(paymentService.verifyPayment({ tran_id: 'T1' })).resolves.toMatchObject({ verified: false });
    expect(get).not.toHaveBeenCalled();
  });
});

describe('paymentService.initiatePayment', () => {
  it('sends the given transaction id and amount and no tenant or plan in custom fields', async () => {
    const post = jest.spyOn(axios, 'post').mockResolvedValue({
      data: { status: 'SUCCESS', GatewayPageURL: 'https://pay.example/session' },
    });
    const result = await paymentService.initiatePayment({
      tranId: 'T1',
      amount: 499,
      productName: 'Dokandar plan',
      customer: { name: 'Rahim Uddin', email: 'r@example.com', phone: '01700000000' },
    });
    const form = new URLSearchParams(post.mock.calls[0][1]);
    expect(form.get('tran_id')).toBe('T1');
    expect(form.get('total_amount')).toBe('499');
    expect(form.get('currency')).toBe('BDT');
    expect(form.get('value_a')).toBeNull();
    expect(form.get('value_b')).toBeNull();
    // The gateway POSTs the browser back, so returns go to the backend, which redirects to the app.
    expect(form.get('success_url')).toMatch(/\/api\/v1\/payment\/return\/success$/);
    expect(form.get('fail_url')).toMatch(/\/api\/v1\/payment\/return\/fail$/);
    expect(form.get('cancel_url')).toMatch(/\/api\/v1\/payment\/return\/cancel$/);
    expect(result).toEqual({ paymentUrl: 'https://pay.example/session', tranId: 'T1' });
  });
});

import { createPaymentService } from '../paymentService';

describe('paymentService', () => {
  it('initiate posts the plan and period with the token', async () => {
    const http = { post: jest.fn().mockResolvedValue({ data: { success: true, data: { paymentUrl: 'https://pay.example/s', tranId: 'GB-1' } } }) };
    const service = createPaymentService(http, () => 'tok');
    await expect(service.initiate('dokandar', 'annual')).resolves.toEqual({ paymentUrl: 'https://pay.example/s', tranId: 'GB-1' });
    expect(http.post).toHaveBeenCalledWith('/payment/initiate', { planCode: 'dokandar', period: 'annual' }, { headers: { Authorization: 'Bearer tok' } });
  });

  it("status reads the caller's own payment", async () => {
    const status = { tranId: 'GB 1', status: 'paid', planCode: 'dokandar', billingPeriod: 'monthly' };
    const http = { get: jest.fn().mockResolvedValue({ data: { success: true, data: status } }) };
    const service = createPaymentService(http, () => 'tok');
    await expect(service.status('GB 1')).resolves.toEqual(status);
    expect(http.get).toHaveBeenCalledWith('/payment/success?tran_id=GB%201', { headers: { Authorization: 'Bearer tok' } });
  });
});

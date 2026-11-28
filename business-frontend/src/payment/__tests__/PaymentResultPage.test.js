import React from 'react';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import PaymentResultPage from '../PaymentResultPage';
import { renderWithPlan, FREE } from '../../plan/testing/renderWithPlan';

jest.mock('../../services/planService', () => ({ planService: { fetchEntitlements: jest.fn(), fetchPlans: jest.fn() } }));
const { planService } = require('../../services/planService');

beforeEach(() => planService.fetchPlans.mockRejectedValue(new Error('offline')));

const RESULT = '/business/dashboard/payment/result';
const status = (s) => ({ tranId: 'GB-1', status: s, planCode: 'dokandar', billingPeriod: 'monthly' });
const page = (payment, props = {}) => <PaymentResultPage payment={payment} pollMs={0} {...props} />;

describe('PaymentResultPage', () => {
  it('paid: shows success and reloads the plan', async () => {
    const payment = { status: jest.fn().mockResolvedValue(status('paid')) };
    const view = renderWithPlan(page(payment), { entitlements: FREE, path: `${RESULT}?tran_id=GB-1` });
    expect(await screen.findByText('আপনার প্ল্যান চালু হয়েছে')).toBeInTheDocument();
    expect(screen.getByText(/দোকানদার/)).toBeInTheDocument();
    expect(payment.status).toHaveBeenCalledWith('GB-1');
    expect(screen.getByRole('button', { name: 'ড্যাশবোর্ডে যান' })).toBeInTheDocument();
    // PlanProvider loaded entitlements once on mount, then once more after the payment
    await waitFor(() => expect(view.fetchEntitlements).toHaveBeenCalledTimes(2));
  });

  it('cancelled: shows failure and retry goes to the upgrade page with the plan', async () => {
    const payment = { status: jest.fn().mockResolvedValue(status('pending')) };
    renderWithPlan(page(payment), { entitlements: FREE, path: `${RESULT}?tran_id=GB-1&outcome=cancel` });
    expect(await screen.findByText('পেমেন্ট সম্পন্ন হয়নি')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(screen.getByText('UPGRADE ?plan=dokandar')).toBeInTheDocument();
  });

  it('failed status shows failure even without an outcome', async () => {
    const payment = { status: jest.fn().mockResolvedValue(status('failed')) };
    renderWithPlan(page(payment), { entitlements: FREE, path: `${RESULT}?tran_id=GB-1` });
    expect(await screen.findByText('পেমেন্ট সম্পন্ন হয়নি')).toBeInTheDocument();
  });

  it('pending: checks again until paid', async () => {
    const payment = {
      status: jest.fn()
        .mockResolvedValueOnce(status('pending'))
        .mockResolvedValueOnce(status('pending'))
        .mockResolvedValueOnce(status('paid')),
    };
    renderWithPlan(page(payment), { entitlements: FREE, path: `${RESULT}?tran_id=GB-1` });
    expect(await screen.findByText('আপনার প্ল্যান চালু হয়েছে')).toBeInTheDocument();
    expect(payment.status).toHaveBeenCalledTimes(3);
  });

  it('pending too long: offers to check again', async () => {
    const payment = { status: jest.fn().mockResolvedValue(status('pending')) };
    renderWithPlan(page(payment, { maxPolls: 2 }), { entitlements: FREE, path: `${RESULT}?tran_id=GB-1` });
    expect(await screen.findByRole('button', { name: 'আবার দেখুন' })).toBeInTheDocument();
    expect(screen.getByText('পেমেন্ট যাচাই হচ্ছে…')).toBeInTheDocument();
    expect(payment.status).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'আবার দেখুন' }));
    await waitFor(() => expect(payment.status).toHaveBeenCalledTimes(4));
  });

  it('no transaction id: not found, without asking the server', async () => {
    const payment = { status: jest.fn() };
    renderWithPlan(page(payment), { entitlements: FREE, path: RESULT });
    expect(await screen.findByText('পেমেন্ট পাওয়া যায়নি')).toBeInTheDocument();
    expect(payment.status).not.toHaveBeenCalled();
  });

  it("someone else's or unknown payment: not found", async () => {
    const payment = { status: jest.fn().mockRejectedValue({ response: { status: 404 } }) };
    renderWithPlan(page(payment), { entitlements: FREE, path: `${RESULT}?tran_id=GB-X` });
    expect(await screen.findByText('পেমেন্ট পাওয়া যায়নি')).toBeInTheDocument();
  });
});

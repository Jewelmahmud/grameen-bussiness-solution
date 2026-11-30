import React from 'react';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import SubscriptionSettingsPage from '../SubscriptionSettingsPage';
import { renderWithPlan, DOKANDAR, FREE } from '../../../plan/testing/renderWithPlan';

const makeBillingApi = (overrides = {}) => ({
  getCurrent: jest.fn().mockResolvedValue({
    planCode: 'dokandar',
    plan_name: 'দোকানদার',
    plan_name_en: 'Dokandar',
    billingPeriod: 'monthly',
    status: 'active',
    state: 'active',
    amount: 499,
    currency_code: 'BDT',
    start_date: '2026-11-01',
    end_date: '2026-12-01',
    daysLeft: 6,
    graceDaysLeft: 0,
    graceEndsAt: '2026-12-08',
    trialEligible: false,
    limits: { products: 1500, users: 3, businesses: 1, warehouses: 1 },
  }),
  listInvoices: jest.fn().mockResolvedValue([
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
      period_start: '2026-11-01',
      period_end: '2026-12-01',
    },
  ]),
  startTrial: jest.fn().mockResolvedValue({ planCode: 'dokandar', status: 'trial' }),
  switchPlan: jest.fn().mockResolvedValue({ plan: 'vendor_free', amount: 0 }),
  ...overrides,
});

describe('SubscriptionSettingsPage', () => {
  test('names the free plan when the answer carries no plan name', async () => {
    const billing = makeBillingApi({ getCurrent: jest.fn().mockResolvedValue({ state: 'free', amount: 0, limits: {} }) });
    renderWithPlan(<SubscriptionSettingsPage billing={billing} />, { entitlements: FREE });
    expect(await screen.findByText('গ্রামীণ ভেন্ডর')).toBeInTheDocument();
    expect(screen.queryByText('লিগ্যাসি প্ল্যান')).not.toBeInTheDocument();
  });

  test('displays current plan, status chip, limits, and subscription invoices', async () => {
    const billing = makeBillingApi();
    renderWithPlan(<SubscriptionSettingsPage billing={billing} />, { entitlements: DOKANDAR });

    expect(await screen.findByText('দোকানদার')).toBeInTheDocument();
    expect(screen.getByText('সক্রিয়')).toBeInTheDocument();
    expect(screen.getByText('INV-SUB-202611-0001')).toBeInTheDocument();
  });

  test('displays grace period warning alert with renew CTA', async () => {
    const billing = makeBillingApi({
      getCurrent: jest.fn().mockResolvedValue({
        planCode: 'dokandar',
        plan_name: 'দোকানদার',
        billingPeriod: 'monthly',
        status: 'active',
        state: 'grace',
        amount: 499,
        start_date: '2026-10-20',
        end_date: '2026-11-20',
        daysLeft: 0,
        graceDaysLeft: 2,
        graceEndsAt: '2026-11-27',
        trialEligible: false,
      }),
    });
    renderWithPlan(<SubscriptionSettingsPage billing={billing} />, { entitlements: DOKANDAR });

    expect(await screen.findByText('গ্রেস পিরিয়ড')).toBeInTheDocument();
    expect(screen.getByText(/গ্রেস পিরিয়ডে/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'এখনই রিনিউ করুন' })).toBeInTheDocument();
  });

  test('displays expired error alert when subscription expired', async () => {
    const billing = makeBillingApi({
      getCurrent: jest.fn().mockResolvedValue({
        planCode: 'dokandar',
        plan_name: 'দোকানদার',
        billingPeriod: 'monthly',
        status: 'expired',
        state: 'expired',
        amount: 499,
        start_date: '2026-10-01',
        end_date: '2026-11-01',
        daysLeft: 0,
        graceDaysLeft: 0,
        trialEligible: false,
      }),
    });
    renderWithPlan(<SubscriptionSettingsPage billing={billing} />, { entitlements: DOKANDAR });

    expect(await screen.findByText('মেয়াদোত্তীর্ণ')).toBeInTheDocument();
    expect(screen.getByText(/মেয়াদ শেষ হয়ে গেছে/)).toBeInTheDocument();
  });

  test('lets eligible free vendor start a 14-day trial', async () => {
    const billing = makeBillingApi({
      getCurrent: jest.fn().mockResolvedValue({
        planCode: 'vendor_free',
        plan_name: 'গ্রামীণ ভেন্ডর',
        billingPeriod: 'monthly',
        status: 'active',
        state: 'free',
        amount: 0,
        trialEligible: true,
        limits: { products: 100, users: 1, businesses: 1, warehouses: 0 },
      }),
      listInvoices: jest.fn().mockResolvedValue([]),
    });
    renderWithPlan(<SubscriptionSettingsPage billing={billing} />, { entitlements: FREE });

    const trialBtn = await screen.findByRole('button', { name: '১৪ দিনের ফ্রি ট্রায়াল শুরু করুন' });
    fireEvent.click(trialBtn);
    await waitFor(() => expect(billing.startTrial).toHaveBeenCalledWith('dokandar'));
  });

  test('shows friendly empty state when there are no invoices', async () => {
    const billing = makeBillingApi({ listInvoices: jest.fn().mockResolvedValue([]) });
    renderWithPlan(<SubscriptionSettingsPage billing={billing} />, { entitlements: DOKANDAR });

    expect(await screen.findByText('এখনও কোনো সাবস্ক্রিপশন ইনভয়েস নেই')).toBeInTheDocument();
  });
});

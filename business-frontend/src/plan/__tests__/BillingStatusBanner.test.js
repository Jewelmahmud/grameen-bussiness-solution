import React from 'react';
import { screen, waitFor } from '@testing-library/react';
import BillingStatusBanner from '../BillingStatusBanner';
import { renderWithPlan, DOKANDAR, FREE } from '../testing/renderWithPlan';

describe('BillingStatusBanner', () => {
  test('shows warning banner during grace period with days remaining', async () => {
    renderWithPlan(<BillingStatusBanner />, {
      entitlements: {
        ...DOKANDAR,
        billing: { state: 'grace', graceDaysLeft: 3, graceEndsAt: '2026-11-28', hasPaidAccess: true },
      },
    });
    expect(await screen.findByText(/গ্রেস পিরিয়ডে/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'রিনিউ করুন' })).toBeInTheDocument();
  });

  test('shows error banner when paid subscription is expired', async () => {
    renderWithPlan(<BillingStatusBanner />, {
      entitlements: {
        ...DOKANDAR,
        billing: { state: 'expired', graceDaysLeft: 0, hasPaidAccess: false },
      },
    });
    expect(await screen.findByText(/মেয়াদ শেষ হয়ে গেছে/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'রিনিউ করুন' })).toBeInTheDocument();
  });

  test('shows info reminder when trial has 3 or fewer days remaining', async () => {
    renderWithPlan(<BillingStatusBanner />, {
      entitlements: {
        ...DOKANDAR,
        billing: { state: 'trial', daysLeft: 2, trialEndsAt: '2026-11-27', hasPaidAccess: true },
      },
    });
    expect(await screen.findByText(/ফ্রি ট্রায়ালের আর/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'আপগ্রেড করুন' })).toBeInTheDocument();
  });

  test.each([
    ['active', { ...DOKANDAR, billing: { state: 'active', daysLeft: 20, hasPaidAccess: true } }],
    ['free', { ...FREE, billing: { state: 'free', trialEligible: true } }],
    ['legacy', { legacy: true, features: ['pos'], billing: { state: 'legacy' } }],
  ])('renders nothing for %s billing', async (_, entitlements) => {
    const { container, fetchEntitlements } = renderWithPlan(<BillingStatusBanner />, { entitlements });
    await waitFor(() => expect(fetchEntitlements).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

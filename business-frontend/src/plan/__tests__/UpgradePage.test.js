import React from 'react';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import UpgradePage from '../UpgradePage';
import UnlockMoreCard from '../UnlockMoreCard';
import { MENU_FEATURES } from '../../config/planFeatures';
import { renderWithPlan, FREE } from '../testing/renderWithPlan';
import { BusinessProvider } from '../../business/BusinessContext';
import { PlanProvider } from '../../contexts/PlanContext';

jest.mock('../../services/planService', () => ({ planService: { fetchEntitlements: jest.fn(), fetchPlans: jest.fn() } }));
const { planService } = require('../../services/planService');

beforeEach(() => planService.fetchPlans.mockRejectedValue(new Error('offline')));

const UPGRADE = '/business/dashboard/upgrade';
const card = (name) => screen.getByRole('radio', { name: new RegExp(name) });

describe('UpgradePage', () => {
  it('marks the current plan and preselects the plan from the link', async () => {
    renderWithPlan(<UpgradePage />, { entitlements: FREE, path: `${UPGRADE}?plan=byabshayi`, upgradeRoute: false });
    await waitFor(() => expect(within(card('গ্রামীণ ভেন্ডর')).getByText('বর্তমান প্ল্যান')).toBeInTheDocument());
    expect(card('ব্যবসায়ী')).toHaveAttribute('aria-checked', 'true');
    expect(card('দোকানদার')).toHaveAttribute('aria-checked', 'false');
  });

  it('preselects the plan asked for at sign-up when the link has none', async () => {
    renderWithPlan(<UpgradePage />, { entitlements: { ...FREE, requestedPlanCode: 'dokandar' }, path: UPGRADE, upgradeRoute: false });
    await waitFor(() => expect(card('দোকানদার')).toHaveAttribute('aria-checked', 'true'));
  });

  it('preselects the first paid plan when nothing was asked for', async () => {
    renderWithPlan(<UpgradePage />, { entitlements: FREE, path: UPGRADE, upgradeRoute: false });
    await waitFor(() => expect(card('দোকানদার')).toHaveAttribute('aria-checked', 'true'));
  });

  const fakePayment = () => ({
    initiate: jest.fn().mockResolvedValue({ paymentUrl: 'https://pay.example/s', tranId: 'GB-1' }),
    status: jest.fn(),
  });

  it('pays the selected plan monthly by default', async () => {
    const payment = fakePayment();
    const redirect = jest.fn();
    renderWithPlan(<UpgradePage payment={payment} redirect={redirect} />, { entitlements: FREE, path: UPGRADE, upgradeRoute: false });
    fireEvent.click(await screen.findByRole('button', { name: '৳৪৯৯ পরিশোধ করুন' }));
    await waitFor(() => expect(redirect).toHaveBeenCalledWith('https://pay.example/s'));
    expect(payment.initiate).toHaveBeenCalledWith('dokandar', 'monthly');
  });

  it('yearly toggle changes prices and the amount paid', async () => {
    const payment = fakePayment();
    const redirect = jest.fn();
    renderWithPlan(<UpgradePage payment={payment} redirect={redirect} />, { entitlements: FREE, path: UPGRADE, upgradeRoute: false });
    fireEvent.click(await screen.findByRole('button', { name: 'বার্ষিক' }));
    expect(within(card('দোকানদার')).getByText('৳৪,৯৯০ / বছর')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '৳৪,৯৯০ পরিশোধ করুন' }));
    await waitFor(() => expect(payment.initiate).toHaveBeenCalledWith('dokandar', 'annual'));
  });

  it('the free plan cannot be paid for', async () => {
    renderWithPlan(<UpgradePage payment={fakePayment()} redirect={jest.fn()} />, { entitlements: FREE, path: UPGRADE, upgradeRoute: false });
    fireEvent.click(await screen.findByRole('radio', { name: /গ্রামীণ ভেন্ডর/ }));
    expect(screen.getByRole('button', { name: /পরিশোধ করুন/ })).toBeDisabled();
  });

  it('shows the error when payment cannot start', async () => {
    const payment = fakePayment();
    payment.initiate.mockRejectedValue({ response: { data: { message: 'আগে আপনার ব্যবসা সেটআপ সম্পন্ন করুন' } } });
    const redirect = jest.fn();
    renderWithPlan(<UpgradePage payment={payment} redirect={redirect} />, { entitlements: FREE, path: UPGRADE, upgradeRoute: false });
    fireEvent.click(await screen.findByRole('button', { name: '৳৪৯৯ পরিশোধ করুন' }));
    expect(await screen.findByText('আগে আপনার ব্যবসা সেটআপ সম্পন্ন করুন')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '৳৪৯৯ পরিশোধ করুন' })).toBeEnabled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('clicking a card selects it', async () => {
    renderWithPlan(<UpgradePage />, { entitlements: FREE, path: UPGRADE, upgradeRoute: false });
    fireEvent.click(await screen.findByRole('radio', { name: /এন্টারপ্রাইজ/ }));
    expect(card('এন্টারপ্রাইজ')).toHaveAttribute('aria-checked', 'true');
    expect(card('দোকানদার')).toHaveAttribute('aria-checked', 'false');
  });

  it('fetches industry-tailored plans for the active packs-mode business', async () => {
    const storageMap = new Map([['accessToken', 'tok']]);
    const storage = {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k),
    };
    const businessApiMock = {
      listBusinesses: jest.fn().mockResolvedValue([
        { business_uuid: 'biz-pharm', business_name: 'Pharmacy', business_type_uuid: 'bt-pharm', is_primary: true, is_active: true },
      ]),
    };
    planService.fetchEntitlements.mockResolvedValue({
      ...FREE,
      industry: { featureMode: 'packs', subIndustryId: 'pharmacy_medical_retail', packs: ['pos_retail_operations'] },
    });
    planService.fetchPlans.mockResolvedValue([
      {
        code: 'dokandar',
        name: 'দোকানদার',
        nameEn: 'Dokandar',
        audience: 'b',
        monthly: 499,
        annual: 4990,
        free: false,
        popular: true,
        features: ['marketplace', 'pos', 'inventory'],
        limits: { products: 1500 },
        industry: { subIndustryId: 'pharmacy_medical_retail', packs: ['pos_retail_operations'] },
      },
    ]);

    render(
      <MemoryRouter initialEntries={[UPGRADE]}>
        <BusinessProvider api={businessApiMock} storage={storage}>
          <PlanProvider service={planService}>
            <UpgradePage />
          </PlanProvider>
        </BusinessProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(planService.fetchPlans).toHaveBeenCalledWith('bt-pharm'));
  });

  it('shows unused-days credit breakdown from quote and charges net payable', async () => {
    const payment = fakePayment();
    const billing = {
      getQuote: jest.fn().mockResolvedValue({
        action: 'upgrade',
        planCode: 'byabshayi',
        period: 'monthly',
        originalAmount: 1199,
        creditAmount: 249.5,
        netPayable: 949.5,
        remainingDays: 15,
        instantSwitch: false,
      }),
      startTrial: jest.fn(),
      switchPlan: jest.fn(),
    };
    const redirect = jest.fn();
    renderWithPlan(<UpgradePage payment={payment} billing={billing} redirect={redirect} />, {
      entitlements: { ...FREE, planCode: 'dokandar', free: false, billing: { state: 'active', trialEligible: false } },
      path: `${UPGRADE}?plan=byabshayi`,
      upgradeRoute: false,
    });

    expect(await screen.findByText(/অব্যবহৃত দিনের ক্রেডিট/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /৯৪৯\.৫.*পরিশোধ করুন/ }));
    await waitFor(() => expect(payment.initiate).toHaveBeenCalledWith('byabshayi', 'monthly'));
  });

  it('starts a 14-day trial when the tenant is trialEligible', async () => {
    const billing = {
      getQuote: jest.fn().mockResolvedValue({
        action: 'activate',
        planCode: 'dokandar',
        period: 'monthly',
        originalAmount: 499,
        creditAmount: 0,
        netPayable: 499,
        remainingDays: 0,
        instantSwitch: false,
      }),
      startTrial: jest.fn().mockResolvedValue({ planCode: 'dokandar', status: 'trial' }),
      switchPlan: jest.fn(),
    };
    renderWithPlan(<UpgradePage payment={fakePayment()} billing={billing} redirect={jest.fn()} />, {
      entitlements: { ...FREE, billing: { state: 'free', trialEligible: true } },
      path: UPGRADE,
      upgradeRoute: false,
    });

    const trialBtn = await screen.findByRole('button', { name: '১৪ দিনের ফ্রি ট্রায়াল শুরু করুন' });
    fireEvent.click(trialBtn);
    await waitFor(() => expect(billing.startTrial).toHaveBeenCalledWith('dokandar'));
  });

  it('asks for no price quote for a platform admin', async () => {
    const billing = { getQuote: jest.fn().mockResolvedValue(null), startTrial: jest.fn(), switchPlan: jest.fn() };
    const { fetchEntitlements } = renderWithPlan(<UpgradePage payment={fakePayment()} billing={billing} redirect={jest.fn()} />, {
      entitlements: { bypass: true, planCode: null, free: false, features: [] },
      path: `${UPGRADE}?plan=byabshayi`,
      upgradeRoute: false,
    });
    await waitFor(() => expect(fetchEntitlements).toHaveBeenCalled());
    billing.getQuote.mockClear();
    fireEvent.click(await screen.findByRole('radio', { name: /দোকানদার/ }));
    expect(billing.getQuote).not.toHaveBeenCalled();
  });

  it('switches immediately without gateway when credit covers full target plan', async () => {
    const payment = fakePayment();
    const billing = {
      getQuote: jest.fn().mockResolvedValue({
        action: 'downgrade',
        planCode: 'dokandar',
        period: 'monthly',
        originalAmount: 499,
        creditAmount: 499,
        netPayable: 0,
        remainingDays: 200,
        instantSwitch: true,
      }),
      startTrial: jest.fn(),
      switchPlan: jest.fn().mockResolvedValue({ plan: 'dokandar', amount: 0 }),
    };
    renderWithPlan(<UpgradePage payment={payment} billing={billing} redirect={jest.fn()} />, {
      entitlements: { ...FREE, planCode: 'enterprise', free: false, billing: { state: 'active', trialEligible: false } },
      path: `${UPGRADE}?plan=dokandar`,
      upgradeRoute: false,
    });

    const switchBtn = await screen.findByRole('button', { name: 'ক্রেডিট দিয়ে প্ল্যান পরিবর্তন করুন' });
    fireEvent.click(switchBtn);
    await waitFor(() => expect(billing.switchPlan).toHaveBeenCalledWith('dokandar', 'monthly'));
    expect(payment.initiate).not.toHaveBeenCalled();
  });
});

describe('UnlockMoreCard', () => {
  it('lists locked modules for a free vendor and opens the upgrade page', async () => {
    renderWithPlan(<UnlockMoreCard />, { entitlements: FREE });
    expect(await screen.findByText('পিওএস')).toBeInTheDocument();
    expect(screen.getByText('হিসাব')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'প্ল্যান দেখুন' }));
    expect(screen.getByText(/^UPGRADE\s*$/)).toBeInTheDocument();
  });

  it('renders nothing when the plan has every menu feature', async () => {
    const full = { ...FREE, free: false, features: [...MENU_FEATURES] };
    const { container } = renderWithPlan(<UnlockMoreCard />, { entitlements: full });
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});

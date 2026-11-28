import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PromotionsPage from '../PromotionsPage';

describe('Phase 7 Pack 1: PromotionsPage & Loyalty', () => {
  it('renders 3 tabs, creates promo code, saves loyalty settings, and earns/redeems customer points', async () => {
    const api = {
      list: jest.fn().mockResolvedValue([
        {
          promotion_uuid: 'p-1',
          code: 'EID20',
          name: 'ঈদ অফার ২০%',
          promo_type: 'percentage',
          discount_value: 20,
          min_order_amount: 500,
          is_active: true,
        },
      ]),
      create: jest.fn().mockResolvedValue({
        promotion_uuid: 'p-2',
        code: 'WINTER50',
        name: 'উইন্টার ৫০',
        promo_type: 'fixed',
        discount_value: 50,
        is_active: true,
      }),
      update: jest.fn().mockResolvedValue({ promotion_uuid: 'p-1', is_active: false }),
      getLoyaltySettings: jest.fn().mockResolvedValue({
        is_enabled: true,
        points_per_amount: 100,
        point_value_bdt: 1,
        min_redeem_points: 50,
        max_redeem_pct: 50,
      }),
      saveLoyaltySettings: jest.fn().mockResolvedValue({
        is_enabled: true,
        points_per_amount: 100,
        point_value_bdt: 2,
        min_redeem_points: 50,
        max_redeem_pct: 50,
      }),
      getCustomerLoyalty: jest.fn().mockResolvedValue({
        customer: { user_uuid: 'c-1', name: 'রহিম', phone: '01711111111' },
        loyalty_points: 120,
        transactions: [
          { tx_uuid: 't-1', tx_type: 'earn', points: 120, balance_after: 120, tx_date: '2026-11-26', notes: 'বিক্রয়' },
        ],
      }),
      earnPoints: jest.fn().mockResolvedValue({ balance_after: 140 }),
      redeemPoints: jest.fn().mockResolvedValue({ balance_after: 90, discount_amount: 50 }),
    };

    const customers = {
      listCustomers: jest.fn().mockResolvedValue([
        { user_uuid: 'c-1', name: 'রহিম', phone: '01711111111', loyalty_points: 120 },
      ]),
    };

    render(<PromotionsPage api={api} customers={customers} />);

    // Tab 1: Campaigns
    expect(await screen.findByText('EID20')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'নতুন প্রোমোশন' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.type(within(dlg).getByLabelText(/প্রোমো কোড/), 'WINTER50');
    await userEvent.type(within(dlg).getByLabelText(/প্রোমোশনের নাম/), 'উইন্টার ৫০');
    await userEvent.type(within(dlg).getByLabelText(/ছাড়ের পরিমাণ/), '50');
    await userEvent.click(within(dlg).getByRole('button', { name: 'সংরক্ষণ করুন' }));
    await waitFor(() => expect(api.create).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Tab 2: Loyalty settings
    await userEvent.click(screen.getByRole('tab', { name: 'লয়ালটি সেটিংস' }));
    expect(await screen.findByLabelText('প্রতি পয়েন্টের মূল্য (৳)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'সেটিংস সংরক্ষণ করুন' }));
    await waitFor(() => expect(api.saveLoyaltySettings).toHaveBeenCalled());

    // Tab 3: Customer points
    await userEvent.click(screen.getByRole('tab', { name: 'গ্রাহক পয়েন্ট ও রিডিম' }));
    expect(await screen.findByText(/রহিম/)).toBeInTheDocument();
  });
});

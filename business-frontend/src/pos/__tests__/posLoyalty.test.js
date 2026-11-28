import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildPosSalePayload } from '../posCheckout';
import PosLoyaltyPanel from '../PosLoyaltyPanel';

describe('POS loyalty checkout payload & PosLoyaltyPanel', () => {
  it('buildPosSalePayload attaches customer_uuid and loyalty_redeem_points on cash sales', () => {
    const body = buildPosSalePayload({
      cart: [{ id: 'p-1', price: 500, quantity: 1 }],
      discountAmount: 50,
      paymentMethod: 'cash',
      clientUuid: 'cli-1',
      customerId: 'cust-1',
      loyaltyRedeemPoints: 50,
    });
    expect(body.customer_uuid).toBe('cust-1');
    expect(body.loyalty_redeem_points).toBe(50);
    expect(body.total_amount).toBe(450);
  });

  it('PosLoyaltyPanel loads customer points, computes earn preview, and applies redeem discount', async () => {
    const promoApi = {
      getLoyaltySettings: jest.fn().mockResolvedValue({
        is_enabled: true,
        points_per_amount: 100,
        point_value_bdt: 2,
        min_redeem_points: 20,
        max_redeem_pct: 50,
      }),
      getCustomerLoyalty: jest.fn().mockResolvedValue({
        loyalty_points: 80,
        customer: { user_uuid: 'cust-1', name: 'করিম', phone: '01711000111' },
      }),
    };
    const custApi = {
      listCustomers: jest.fn().mockResolvedValue([
        { user_uuid: 'cust-1', name: 'করিম', phone: '01711000111' },
      ]),
    };
    const onChange = jest.fn();

    render(
      <PosLoyaltyPanel
        orderSubtotal={1000}
        baseDiscount={0}
        promoApi={promoApi}
        custApi={custApi}
        onChange={onChange}
      />,
    );

    // Select customer
    const select = await screen.findByLabelText(/লয়ালটি গ্রাহক/);
    await userEvent.click(select);
    await userEvent.click(await screen.findByRole('option', { name: /করিম/ }));

    // Shows available balance (80) and estimated earned points (10 on ৳1000)
    expect(await screen.findByText(/উপলব্ধ পয়েন্ট: ৮০/)).toBeInTheDocument();
    expect(screen.getByText(/অর্জিত হবে: \+১০/)).toBeInTheDocument();

    // Enter 30 points to redeem -> 30 * 2 = ৳60 discount
    const input = screen.getByLabelText(/রিডিম পয়েন্ট/);
    await userEvent.type(input, '30');

    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
        customerId: 'cust-1',
        redeemPoints: 30,
        redeemDiscount: 60,
        error: '',
      }));
    });
  });
});

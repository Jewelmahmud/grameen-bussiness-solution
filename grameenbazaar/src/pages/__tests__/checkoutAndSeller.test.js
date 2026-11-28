import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CartProvider } from '../../contexts/CartContext';
import CheckoutPage from '../CheckoutPage';
import SellerSignupRedirect from '../SellerSignupRedirect';
import { sellerSignupUrl } from '../../config/appConfig';

jest.mock('../../components/Header', () => () => null);
jest.mock('../../components/Footer', () => () => null);

let mockUser = null;
const mockOpenAuthPopup = jest.fn();

jest.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));
jest.mock('../../contexts/AuthPopupContext', () => ({
  useAuthPopup: () => ({ openAuthPopup: mockOpenAuthPopup }),
}));

const renderWithCart = (ui, items) => {
  localStorage.clear();
  if (items) localStorage.setItem('gb.cart.v1', JSON.stringify(items));
  return render(<CartProvider><MemoryRouter>{ui}</MemoryRouter></CartProvider>);
};

describe('CheckoutPage', () => {
  const items = [
    { id: '11111111-1111-4111-8111-111111111111', name: 'Rice', price: 430, quantity: 2, sellerId: 'b-1', sellerName: 'Karim Store' },
    { id: '22222222-2222-4222-8222-222222222222', name: 'Dal', price: 120, quantity: 1, sellerId: 'b-2', sellerName: 'Rahim Store' },
  ];

  beforeEach(() => {
    mockUser = null;
    mockOpenAuthPopup.mockClear();
  });

  it('shows the cart grouped by seller with delivery fee and total', async () => {
    renderWithCart(<CheckoutPage />, items);
    expect(await screen.findByText('Karim Store')).toBeInTheDocument();
    expect(screen.getByText('Rahim Store')).toBeInTheDocument();
    // 980 subtotal + 120 delivery (2 sellers * 60) = 1100
    expect(screen.getByText(/৳১,?১০০/)).toBeInTheDocument();
  });

  it('prompts login when unauthenticated', async () => {
    renderWithCart(<CheckoutPage />, items);
    expect(await screen.findByText(/অর্ডার করতে আপনার অ্যাকাউন্টে লগইন করুন/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'লগইন করে অর্ডার করুন' })).toBeInTheDocument();
  });

  it('places multi-vendor order when authenticated and shows order confirmation', async () => {
    mockUser = { id: 'u-1', firstName: 'Karim', phone: '01711000001' };
    const fakeApi = {
      placeOrder: jest.fn().mockResolvedValue({
        order_count: 2,
        grand_total: 1100,
        orders: [{ order_uuid: 'o1', order_number: 'GB-202611-0001', total_amount: 920 }],
      }),
    };

    renderWithCart(<CheckoutPage api={fakeApi} />, items);
    const addrInput = await screen.findByLabelText(/বিস্তারিত ঠিকানা/i);
    fireEvent.change(addrInput, { target: { value: 'Dhanmondi, Dhaka' } });
    fireEvent.click(screen.getByRole('button', { name: 'অর্ডার করুন' }));

    await waitFor(() => expect(fakeApi.placeOrder).toHaveBeenCalledWith(expect.objectContaining({
      payment_method: 'cod',
      shipping_address: expect.objectContaining({ address: 'Dhanmondi, Dhaka' }),
    })));
    expect(await screen.findByText(/অর্ডার সফলভাবে সম্পন্ন হয়েছে!/)).toBeInTheDocument();
    expect(screen.getByText('GB-202611-0001')).toBeInTheDocument();
  });

  it('sends an empty cart back to shopping', async () => {
    renderWithCart(<CheckoutPage />, null);
    expect(await screen.findByText('আপনার কার্ট খালি')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'কেনাকাটা শুরু করুন' })).toHaveAttribute('href', '/');
  });
});

describe('seller signup', () => {
  it('points to Grameen Business registration', () => {
    expect(sellerSignupUrl()).toBe('https://business.grameenbazaar.com/register?source=grameenbazaar');
  });

  it('sends the visitor to Grameen Business and offers a link if the redirect is blocked', () => {
    const go = jest.fn();
    render(<MemoryRouter><SellerSignupRedirect go={go} /></MemoryRouter>);
    expect(go).toHaveBeenCalledWith(sellerSignupUrl());
    expect(screen.getByRole('link', { name: 'গ্রামীণ বিজনেসে চালিয়ে যান' })).toHaveAttribute('href', sellerSignupUrl());
  });
});

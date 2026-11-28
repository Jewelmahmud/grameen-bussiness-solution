import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CartProvider } from '../../contexts/CartContext';
import CheckoutPage from '../CheckoutPage';
import SellerSignupRedirect from '../SellerSignupRedirect';
import { sellerSignupUrl } from '../../config/appConfig';

jest.mock('../../components/Header', () => () => null);
jest.mock('../../components/Footer', () => () => null);

const renderWithCart = (ui, items) => {
  localStorage.clear();
  if (items) localStorage.setItem('gb.cart.v1', JSON.stringify(items));
  return render(<CartProvider><MemoryRouter>{ui}</MemoryRouter></CartProvider>);
};

describe('CheckoutPage (orders not live yet)', () => {
  const items = [
    { id: 'p-1', name: 'Rice', price: 430, quantity: 2, sellerId: 'b-1', sellerName: 'Karim Store' },
    { id: 'p-2', name: 'Dal', price: 120, quantity: 1, sellerId: 'b-2', sellerName: 'Rahim Store' },
  ];

  it('shows the cart grouped by seller with the total', async () => {
    renderWithCart(<CheckoutPage />, items);
    expect(await screen.findByText('Karim Store')).toBeInTheDocument();
    expect(screen.getByText('Rahim Store')).toBeInTheDocument();
    expect(screen.getByText('৳৯৮০')).toBeInTheDocument();
  });

  it('explains online ordering is coming soon and cannot place an order', async () => {
    renderWithCart(<CheckoutPage />, items);
    expect(await screen.findByText(/অনলাইন অর্ডার শীঘ্রই চালু হচ্ছে/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'অর্ডার করুন' })).toBeDisabled();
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

/**
 * The cart must show what checkout and the server charge: ৳60 delivery per seller,
 * no free delivery, no discount (owner, 2026-11-28: the offer is dropped).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CartProvider } from '../../contexts/CartContext';
import Cart from '../Cart';
import CheckoutPage from '../CheckoutPage';
import Help from '../Help';
import DeliveryPolicy from '../DeliveryPolicy';
import { formatTaka } from '../../components/ProductCard';
import { formatPriceWithBengaliDigits } from '../../utils/priceUtils';

jest.mock('../../components/Header', () => () => null);
jest.mock('../../components/Footer', () => () => null);
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null, isAuthenticated: false }) }));
jest.mock('../../contexts/AuthPopupContext', () => ({ useAuthPopup: () => ({ openAuthPopup: () => {} }) }));

const line = (id, price, sellerId, quantity = 1) => ({
  id, name: `Item ${id}`, price, image: null, sellerId, sellerName: `Store ${sellerId}`, quantity,
});

const CARTS = [
  ['one seller above the old offer limits', [line('a', 2500, 's1')], { delivery: 60, total: 2560 }],
  ['two sellers', [line('a', 300, 's1'), line('b', 400, 's2')], { delivery: 120, total: 820 }],
  ['several items from one seller', [line('a', 700, 's1', 3), line('b', 50, 's1')], { delivery: 60, total: 2210 }],
];

const show = (page, items) => {
  localStorage.setItem('gb.cart.v1', JSON.stringify(items));
  return render(
    <CartProvider>
      <MemoryRouter>{page}</MemoryRouter>
    </CartProvider>,
  );
};

// The summary rows have no accessible relation between label and amount.
// eslint-disable-next-line testing-library/no-node-access
const amountBeside = (label) => screen.getByText(label).nextElementSibling.textContent;
const taka = (n) => formatPriceWithBengaliDigits(n, true);

beforeEach(() => {
  localStorage.clear();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('cart totals', () => {
  it.each(CARTS)('charges ৳60 per seller and nothing off: %s', async (_name, items, expected) => {
    show(<Cart />, items);
    await screen.findByText('অর্ডার সারাংশ');
    expect(amountBeside('ডেলিভারি চার্জ:')).toBe(taka(expected.delivery));
    expect(amountBeside('মোট:')).toBe(taka(expected.total));
    expect(screen.queryByText('ছাড়:')).not.toBeInTheDocument();
    expect(screen.queryByText(/ফ্রি ডেলিভারি/)).not.toBeInTheDocument();
  });

  it.each(CARTS)('shows the same total as checkout: %s', async (_name, items, expected) => {
    show(<CheckoutPage />, items);
    await screen.findByText('সর্বমোট (ডেলিভারি সহ)');
    expect(amountBeside('সর্বমোট (ডেলিভারি সহ)')).toBe(formatTaka(expected.total));
  });

  it('has no coupon box, because there is no coupon service', async () => {
    show(<Cart />, CARTS[0][1]);
    await screen.findByText('অর্ডার সারাংশ');
    expect(screen.queryByPlaceholderText('কুপন কোড লিখুন')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'কুপন প্রয়োগ করুন' })).not.toBeInTheDocument();
  });
});

describe('published delivery information', () => {
  it('help states the charge that is applied and promises no free delivery', () => {
    const { container } = show(<Help />, []);
    expect(container).toHaveTextContent('প্রতি বিক্রেতার জন্য ডেলিভারি চার্জ ৬০ টাকা।');
    expect(container).not.toHaveTextContent('ফ্রি ডেলিভারি');
  });

  it('the delivery policy promises no free delivery', () => {
    const { container } = show(<DeliveryPolicy />, []);
    expect(container).not.toHaveTextContent('বিনামূল্যে ডেলিভারি');
  });
});

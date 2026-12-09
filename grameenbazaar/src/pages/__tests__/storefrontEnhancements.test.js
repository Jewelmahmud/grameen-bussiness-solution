import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProductCard from '../../components/ProductCard';
import ProductPage from '../ProductPage';
import BazarPage from '../BazarPage';
import StoreDetail from '../StoreDetail';
import CustomerDashboard from '../customer/Dashboard';
import { createMarketplaceApi } from '../../api/marketplace';
import { LocationProvider } from '../../contexts/LocationContext';

jest.mock('../../components/StorefrontLayout', () => {
  const ReactLib = require('react');
  return {
    __esModule: true,
    default: ({ children }) => ReactLib.createElement('div', { 'data-testid': 'layout' }, children),
    useAddToCartWithToast: () => ({ add: jest.fn(), toast: null }),
  };
});

jest.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { firstName: 'Rahim', lastName: 'Uddin', phone: '01711000000', email: 'rahim@example.com' },
    isAuthenticated: true,
  }),
}));

const SELLER_UUID = '22222222-2222-4222-8222-222222222222';
const PROD_UUID = '11111111-1111-4111-8111-111111111111';
const ORDER_UUID = '33333333-3333-4333-8333-333333333333';

const SAMPLE_PRODUCT = {
  id: PROD_UUID,
  name: 'Test Phone X1',
  price: 15000,
  mrp: 16000,
  discountPercent: 6,
  onlineStock: 5,
  averageRating: 4.5,
  reviewCount: 1,
  description: 'A solid smartphone',
  seller: { id: SELLER_UUID, name: 'Test Mobile Shop', logo: null },
  category: { slug: 'electronics', name: 'ইলেকট্রনিক্স', nameEn: 'Electronics' },
};

beforeEach(() => {
  localStorage.clear();
});

describe('Seller store links', () => {
  it('ProductCard links the seller name to /stores/:businessUuid', () => {
    render(
      <MemoryRouter>
        <ProductCard product={SAMPLE_PRODUCT} onAddToCart={jest.fn()} />
      </MemoryRouter>,
    );
    const storeLink = screen.getByRole('link', { name: 'Test Mobile Shop' });
    expect(storeLink).toHaveAttribute('href', `/stores/${SELLER_UUID}`);
  });

  it('ProductPage links the seller to /stores/:businessUuid and shows server error on review failure', async () => {
    const api = {
      getProduct: jest.fn().mockResolvedValue(SAMPLE_PRODUCT),
      listProductReviews: jest.fn().mockResolvedValue({ items: [], average_rating: 0, review_count: 0 }),
      submitProductReview: jest.fn().mockRejectedValue({
        response: { data: { message: 'রিভিউ দিতে হলে পণ্যটি আগে কিনতে হবে' } },
      }),
    };

    render(
      <MemoryRouter initialEntries={[`/products/${PROD_UUID}`]}>
        <Routes>
          <Route path="/products/:id" element={<ProductPage api={api} />} />
        </Routes>
      </MemoryRouter>,
    );

    const storeLink = await screen.findByRole('link', { name: /Test Mobile Shop/ });
    expect(storeLink).toHaveAttribute('href', `/stores/${SELLER_UUID}`);

    fireEvent.click(screen.getByRole('button', { name: 'রিভিউ জমা দিন' }));

    await waitFor(() => {
      expect(api.submitProductReview).toHaveBeenCalledWith(
        PROD_UUID,
        expect.objectContaining({ rating: 5, reviewer_name: 'Rahim Uddin' }),
      );
    });
    expect(await screen.findByText('রিভিউ দিতে হলে পণ্যটি আগে কিনতে হবে')).toBeInTheDocument();
  });
});

describe('CustomerDashboard order detail dialog', () => {
  it('loads and displays order line items and shipping details via getBuyerOrder', async () => {
    const api = {
      listBuyerOrders: jest.fn().mockResolvedValue({
        items: [{
          order_uuid: ORDER_UUID,
          order_number: 'GB-202612-0001',
          order_date: '2026-12-09',
          business_uuid: SELLER_UUID,
          business_name: 'Test Mobile Shop',
          subtotal: 15000,
          shipping_cost: 60,
          total_amount: 15060,
          fulfillment_status: 'placed',
          return_status: 'none',
          item_count: 1,
        }],
        total: 1,
      }),
      getBuyerOrder: jest.fn().mockResolvedValue({
        order_uuid: ORDER_UUID,
        order_number: 'GB-202612-0001',
        order_date: '2026-12-09',
        business_uuid: SELLER_UUID,
        business_name: 'Test Mobile Shop',
        subtotal: 15000,
        shipping_cost: 60,
        total_amount: 15060,
        payment_method: 'cod',
        payment_status: 'unpaid',
        fulfillment_status: 'placed',
        shipping_address: { name: 'Rahim', phone: '01711000000', address: 'House 12, Dhanmondi', city: 'Dhaka' },
        items: [
          { product_uuid: PROD_UUID, product_name: 'Test Phone X1', quantity: 1, unit_price: 15000, total: 15000 },
        ],
      }),
      requestReturn: jest.fn(),
    };

    render(
      <MemoryRouter>
        <CustomerDashboard api={api} />
      </MemoryRouter>,
    );

    const storeLink = await screen.findByRole('link', { name: 'Test Mobile Shop' });
    expect(storeLink).toHaveAttribute('href', `/stores/${SELLER_UUID}`);

    fireEvent.click(screen.getByRole('button', { name: 'বিস্তারিত' }));

    await waitFor(() => expect(api.getBuyerOrder).toHaveBeenCalledWith(ORDER_UUID));
    expect(await screen.findByText('House 12, Dhanmondi, Dhaka')).toBeInTheDocument();
    const productLink = screen.getByRole('link', { name: 'Test Phone X1' });
    expect(productLink).toHaveAttribute('href', `/products/${PROD_UUID}`);
  });
});

describe('Location filtering & bilingual UI', () => {
  it('createMarketplaceApi.listProducts passes location query param', async () => {
    const http = { get: jest.fn().mockResolvedValue({ data: { data: [], pagination: { total: 0 } } }) };
    const api = createMarketplaceApi(http);
    await api.listProducts({ location: 'Dhaka', page: 1 });
    expect(http.get).toHaveBeenCalledWith('/marketplace/products', {
      params: expect.objectContaining({ location: 'Dhaka', page: 1 }),
    });
  });

  it('BazarPage passes selected userLocation district to listProducts and lets user clear it', async () => {
    localStorage.setItem('userLocation', JSON.stringify({ district: 'ঢাকা', upazilla: 'সাভার', bazar: 'সাভার বাজার' }));
    const api = {
      listProducts: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 }),
    };

    render(
      <LocationProvider>
        <MemoryRouter initialEntries={['/electronics-bazar']}>
          <BazarPage api={api} />
        </MemoryRouter>
      </LocationProvider>,
    );

    await waitFor(() => {
      expect(api.listProducts).toHaveBeenCalledWith(expect.objectContaining({ location: 'ঢাকা' }));
    });
    expect(screen.getByText(/অবস্থান: ঢাকা/)).toBeInTheDocument();
  });

  it('renders English labels across ProductCard, StoreDetail, and CustomerDashboard when preferredLanguage is en', async () => {
    localStorage.setItem('preferredLanguage', 'en');
    const api = {
      getStore: jest.fn().mockResolvedValue({ id: SELLER_UUID, name: 'Test Mobile Shop', logo: null }),
      listStoreProducts: jest.fn().mockResolvedValue([]),
      listBuyerOrders: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    };

    const { unmount } = render(
      <MemoryRouter>
        <ProductCard product={SAMPLE_PRODUCT} onAddToCart={jest.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'Add to cart' })).toBeInTheDocument();
    unmount();

    const { unmount: unmountStore } = render(
      <MemoryRouter initialEntries={[`/stores/${SELLER_UUID}`]}>
        <Routes>
          <Route path="/stores/:slug" element={<StoreDetail api={api} />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('This store has not published any products yet')).toBeInTheDocument();
    unmountStore();

    render(
      <MemoryRouter>
        <CustomerDashboard api={api} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'My Account' })).toBeInTheDocument();
    expect(await screen.findByText('You have not placed any orders yet.')).toBeInTheDocument();
  });
});

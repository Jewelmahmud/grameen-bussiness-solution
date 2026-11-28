/**
 * "Remove all the fake data and use only what is real" (owner, 2026-11-28): bazaars are the
 * marketplace's real categories, a store is a real seller with its published products, and the
 * shopper's page shows only the signed-in account.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CartProvider } from '../../contexts/CartContext';
import BazarList from '../BazarList';
import BazarDetail from '../BazarDetail';
import StoreDetail from '../StoreDetail';
import CustomerDashboard from '../customer/Dashboard';
import { createMarketplaceApi } from '../../api/marketplace';

jest.mock('../../components/Header', () => () => null);
jest.mock('../../components/Footer', () => () => null);
let mockUser = null;
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));

const STORE = '0f4c3a8e-2222-4c1d-9a7a-000000000002';
const RICE = {
  id: '0f4c3a8e-1111-4c1d-9a7a-000000000001', name: 'Miniket Rice 5kg', image: null, price: 430, mrp: null,
  discountPercent: 0, seller: { id: STORE, name: 'Karim Store', logo: null }, category: { slug: 'fresh-food', name: 'ফ্রেশ খাবার' },
};
const CATEGORY = { id: 'c-1', parentId: null, name: 'ফ্রেশ খাবার', nameEn: 'Fresh food', slug: 'fresh-food', description: 'তাজা পণ্য' };

const at = (path, element, route) => render(
  <CartProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path={route} element={element} /></Routes>
    </MemoryRouter>
  </CartProvider>,
);
const SAMPLE = /চাচকৈড়|খুবজিপুর|দয়াল সুপারশপ|তাজা টমেটো|★/;

beforeEach(() => { localStorage.clear(); mockUser = null; });

describe('BazarList', () => {
  it('lists the marketplace categories, each opening its products', async () => {
    at('/bazars', <BazarList api={{ listCategories: jest.fn().mockResolvedValue([CATEGORY]) }} />, '/bazars');
    expect(await screen.findByRole('link', { name: /ফ্রেশ খাবার/ })).toHaveAttribute('href', '/bazars/fresh-food');
    expect(screen.queryByText(SAMPLE)).not.toBeInTheDocument();
  });
  it('says when there are none yet, and when they cannot be loaded', async () => {
    const { unmount } = at('/bazars', <BazarList api={{ listCategories: jest.fn().mockResolvedValue([]) }} />, '/bazars');
    expect(await screen.findByText('এখনো কোনো বাজার বিভাগ নেই')).toBeInTheDocument();
    unmount();
    at('/bazars', <BazarList api={{ listCategories: jest.fn().mockRejectedValue(new Error('x')) }} />, '/bazars');
    expect(await screen.findByText('বাজারের তালিকা লোড করা যায়নি')).toBeInTheDocument();
  });
});

describe('BazarDetail', () => {
  it('shows the category with its real products', async () => {
    const api = {
      listCategories: jest.fn().mockResolvedValue([CATEGORY]),
      listProducts: jest.fn().mockResolvedValue({ items: [RICE], total: 1, page: 1, limit: 20 }),
    };
    at('/bazars/fresh-food', <BazarDetail api={api} />, '/bazars/:slug');
    expect(await screen.findByRole('heading', { name: 'ফ্রেশ খাবার' })).toBeInTheDocument();
    expect(await screen.findByText('Miniket Rice 5kg')).toBeInTheDocument();
    expect(api.listProducts).toHaveBeenCalledWith({ category: 'fresh-food', search: undefined, page: 1 });
  });
  it('says when no such bazaar exists', async () => {
    const api = { listCategories: jest.fn().mockResolvedValue([CATEGORY]), listProducts: jest.fn().mockResolvedValue({ items: [], total: 0 }) };
    at('/bazars/chanchkoir-bazar', <BazarDetail api={api} />, '/bazars/:slug');
    expect(await screen.findByText('বাজারটি পাওয়া যায়নি')).toBeInTheDocument();
    expect(screen.queryByText(SAMPLE)).not.toBeInTheDocument();
  });
});

describe('StoreDetail', () => {
  const store = { id: STORE, name: 'Karim Store', logo: null, type: 'মুদি দোকান', address: 'নাটোর', phone: '01700000000' };
  it('shows the seller and what it has published', async () => {
    const api = { getStore: jest.fn().mockResolvedValue(store), listStoreProducts: jest.fn().mockResolvedValue([RICE]) };
    at(`/stores/${STORE}`, <StoreDetail api={api} />, '/stores/:slug');
    expect(await screen.findByRole('heading', { name: 'Karim Store' })).toBeInTheDocument();
    expect(screen.getByText(/নাটোর/)).toBeInTheDocument();
    expect(await screen.findByText('Miniket Rice 5kg')).toBeInTheDocument();
    expect(api.listStoreProducts).toHaveBeenCalledWith(STORE);
  });
  it('says when there is no such store, without asking for a made-up address', async () => {
    const api = { getStore: jest.fn().mockResolvedValue(null), listStoreProducts: jest.fn() };
    at('/stores/dayaal-supershop', <StoreDetail api={api} />, '/stores/:slug');
    expect(await screen.findByText('দোকানটি পাওয়া যায়নি')).toBeInTheDocument();
    expect(screen.queryByText(SAMPLE)).not.toBeInTheDocument();
  });
});

describe('marketplace API: stores', () => {
  it('reads a seller and its live products', async () => {
    const http = {
      get: jest.fn(async (url) => ({
        data: url.endsWith('/products')
          ? { data: [{ product_uuid: 'p', name: 'চাল', selling_price: '60' }] }
          : { data: { business_uuid: STORE, business_name: 'Karim Store', logo_url: null, business_type_name_bn: 'মুদি', address: 'নাটোর', phone: '017', tenant_uuid: 't' } },
      })),
    };
    const api = createMarketplaceApi(http);
    expect(await api.getStore(STORE)).toEqual({ id: STORE, name: 'Karim Store', logo: null, type: 'মুদি', address: 'নাটোর', phone: '017' });
    expect(http.get).toHaveBeenCalledWith(`/businesses/${STORE}`);
    expect((await api.listStoreProducts(STORE))[0]).toMatchObject({ id: 'p', price: 60 });
    expect(http.get).toHaveBeenCalledWith(`/marketplace/businesses/${STORE}/products`, { params: { limit: 100 } });
  });
  it('answers null for an unknown or malformed store', async () => {
    const http = { get: jest.fn().mockRejectedValue({ response: { status: 404 } }) };
    const api = createMarketplaceApi(http);
    expect(await api.getStore(STORE)).toBeNull();
    expect(await api.getStore('dayaal-supershop')).toBeNull();
    expect(http.get).toHaveBeenCalledTimes(1);
  });
});

describe('Shopper account page', () => {
  it('shows the signed-in account and loads buyer orders', async () => {
    mockUser = { firstName: 'রহিমা', lastName: 'বেগম', phone: '01712345678', email: 'r@example.com' };
    const fakeApi = {
      listBuyerOrders: jest.fn().mockResolvedValue({
        items: [{
          order_uuid: 'o1',
          order_number: 'GB-202611-0001',
          business_name: 'Karim Store',
          order_date: '2026-11-28',
          item_count: 2,
          total_amount: 500,
          fulfillment_status: 'placed',
        }],
      }),
    };
    at('/customer/dashboard', <CustomerDashboard api={fakeApi} />, '/customer/dashboard');
    expect(screen.getByText('রহিমা বেগম')).toBeInTheDocument();
    expect(screen.getByText('01712345678')).toBeInTheDocument();
    expect(await screen.findByText('GB-202611-0001')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'কার্ট দেখুন' })).toHaveAttribute('href', '/cart');
  });
});

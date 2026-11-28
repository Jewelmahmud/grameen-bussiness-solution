import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CartProvider } from '../../contexts/CartContext';
import BazarPage from '../BazarPage';
import SearchPage from '../SearchPage';
import ProductPage from '../ProductPage';

jest.mock('../../components/Header', () => () => null);
jest.mock('../../components/Footer', () => () => null);
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

const RICE = {
  id: '0f4c3a8e-1111-4c1d-9a7a-000000000001',
  name: 'Miniket Rice 5kg',
  image: null,
  description: 'Fresh, clean rice from Natore.',
  price: 430,
  mrp: 500,
  discountPercent: 14,
  seller: { id: 'b-1', name: 'Karim Store', logo: null },
  category: { slug: 'fresh-food', name: 'ফ্রেশ খাবার', nameEn: 'Fresh food' },
};

const listResult = (items) => ({ items, total: items.length, page: 1, limit: 20 });
const fakeApi = (overrides = {}) => ({
  listProducts: jest.fn().mockResolvedValue(listResult([RICE])),
  getProduct: jest.fn().mockResolvedValue(RICE),
  ...overrides,
});

function renderAt(path, api) {
  return render(
    <CartProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/search" element={<SearchPage api={api} />} />
          <Route path="/products/:id" element={<ProductPage api={api} />} />
          <Route path="/:bazarSlug/product/:id" element={<ProductPage api={api} />} />
          <Route path="/cart" element={<div>CART PAGE</div>} />
          <Route path="/:bazarSlug" element={<BazarPage api={api} />} />
        </Routes>
      </MemoryRouter>
    </CartProvider>,
  );
}

beforeEach(() => localStorage.clear());

describe('BazarPage', () => {
  it('shows the bazar title and its marketplace products', async () => {
    const api = fakeApi();
    renderAt('/food-bazar', api);
    expect(screen.getByRole('heading', { name: 'ফ্রেশ খাবার বাজার' })).toBeInTheDocument();
    expect(await screen.findByText('Miniket Rice 5kg')).toBeInTheDocument();
    expect(api.listProducts).toHaveBeenCalledWith({ category: 'fresh-food', search: undefined, page: 1 });
  });

  it('searches inside the bazar', async () => {
    const api = fakeApi();
    renderAt('/food-bazar', api);
    await screen.findByText('Miniket Rice 5kg');
    await userEvent.type(screen.getByRole('searchbox'), 'mango{enter}');
    await waitFor(() => expect(api.listProducts).toHaveBeenLastCalledWith({ category: 'fresh-food', search: 'mango', page: 1 }));
  });

  it('adds a product to the cart and confirms it', async () => {
    renderAt('/food-bazar', fakeApi());
    await userEvent.click(await screen.findByRole('button', { name: 'কার্টে যোগ করুন' }));
    expect(await screen.findByText('কার্টে যোগ হয়েছে')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('gb.cart.v1'))).toEqual([expect.objectContaining({ id: RICE.id, quantity: 1 })]);
  });

  it('the national bazar lists every category', async () => {
    const api = fakeApi();
    renderAt('/national-bazar', api);
    await screen.findByText('Miniket Rice 5kg');
    expect(api.listProducts).toHaveBeenCalledWith({ category: null, search: undefined, page: 1 });
  });
});

describe('SearchPage', () => {
  it.each(['q', 'query'])('searches the marketplace for ?%s=', async (param) => {
    const api = fakeApi();
    renderAt(`/search?${param}=rice`, api);
    expect(await screen.findByText('Miniket Rice 5kg')).toBeInTheDocument();
    expect(api.listProducts).toHaveBeenCalledWith(expect.objectContaining({ category: undefined, search: 'rice', page: 1 }));
    expect(screen.getByRole('heading', { name: /rice/ })).toBeInTheDocument();
  });

  it('asks for a search term and does not call the API without one', () => {
    const api = fakeApi();
    renderAt('/search', api);
    expect(screen.getByText(/কী খুঁজছেন লিখুন/)).toBeInTheDocument();
    expect(api.listProducts).not.toHaveBeenCalled();
  });

  it('says when nothing matched', async () => {
    renderAt('/search?q=zzz', fakeApi({ listProducts: jest.fn().mockResolvedValue(listResult([])) }));
    expect(await screen.findByText('"zzz" এর জন্য কোনো পণ্য পাওয়া যায়নি')).toBeInTheDocument();
  });
});

describe('ProductPage', () => {
  it('shows the product from the marketplace', async () => {
    const api = fakeApi();
    renderAt(`/products/${RICE.id}`, api);
    expect(await screen.findByRole('heading', { name: 'Miniket Rice 5kg' })).toBeInTheDocument();
    expect(screen.getByText('৳৪৩০')).toBeInTheDocument();
    expect(screen.getByText('Karim Store')).toBeInTheDocument();
    expect(screen.getByText('Fresh, clean rice from Natore.')).toBeInTheDocument();
    expect(api.getProduct).toHaveBeenCalledWith(RICE.id);
  });

  it('also works on the old /:bazar/product/:id links', async () => {
    renderAt(`/food-bazar/product/${RICE.id}`, fakeApi());
    expect(await screen.findByRole('heading', { name: 'Miniket Rice 5kg' })).toBeInTheDocument();
  });

  it('adds the chosen quantity to the cart', async () => {
    renderAt(`/products/${RICE.id}`, fakeApi());
    await screen.findByRole('heading', { name: 'Miniket Rice 5kg' });
    await userEvent.click(screen.getByRole('button', { name: 'পরিমাণ বাড়ান' }));
    await userEvent.click(screen.getByRole('button', { name: 'কার্টে যোগ করুন' }));
    expect(JSON.parse(localStorage.getItem('gb.cart.v1'))).toEqual([expect.objectContaining({ id: RICE.id, quantity: 2 })]);
  });

  it('"buy now" adds to the cart and opens the cart', async () => {
    renderAt(`/products/${RICE.id}`, fakeApi());
    await userEvent.click(await screen.findByRole('button', { name: 'এখনই কিনুন' }));
    expect(await screen.findByText('CART PAGE')).toBeInTheDocument();
  });

  it('explains when the product is not available', async () => {
    renderAt('/products/gone', fakeApi({ getProduct: jest.fn().mockResolvedValue(null) }));
    expect(await screen.findByText('পণ্যটি পাওয়া যায়নি')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'হোমপেজে যান' })).toHaveAttribute('href', '/');
  });

  it('shows an error with retry when the API fails', async () => {
    renderAt(`/products/${RICE.id}`, fakeApi({ getProduct: jest.fn().mockRejectedValue(new Error('down')) }));
    expect(await screen.findByText('পণ্য লোড করা যায়নি')).toBeInTheDocument();
  });
});

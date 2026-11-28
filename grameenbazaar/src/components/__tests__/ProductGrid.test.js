import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ProductGrid from '../ProductGrid';
import ProductCard from '../ProductCard';

const PRODUCT = {
  id: 'p-1',
  name: 'Miniket Rice 5kg',
  image: 'https://cdn.example/rice.jpg',
  price: 430,
  mrp: 500,
  discountPercent: 14,
  seller: { id: 'b-1', name: 'Karim Store' },
  category: { slug: 'fresh-food' },
};

const renderIn = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('ProductCard', () => {
  it('shows name, seller, price in taka, MRP and discount, and links to the product page', () => {
    renderIn(<ProductCard product={PRODUCT} onAddToCart={() => {}} />);
    expect(screen.getByText('Miniket Rice 5kg')).toBeInTheDocument();
    expect(screen.getByText('Karim Store')).toBeInTheDocument();
    expect(screen.getByText('৳৪৩০')).toBeInTheDocument();
    expect(screen.getByText('৳৫০০')).toBeInTheDocument();
    expect(screen.getByText('-১৪%')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Miniket Rice 5kg/ })).toHaveAttribute('href', '/products/p-1');
  });

  it('hides MRP and discount when there is no discount', () => {
    renderIn(<ProductCard product={{ ...PRODUCT, mrp: null, discountPercent: 0 }} onAddToCart={() => {}} />);
    expect(screen.queryByText('৳৫০০')).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it('shows a placeholder when there is no image', () => {
    renderIn(<ProductCard product={{ ...PRODUCT, image: null }} onAddToCart={() => {}} />);
    expect(screen.getByRole('img', { name: 'Miniket Rice 5kg' })).toHaveAttribute('src', '/images/product-placeholder.svg');
  });

  it('adds the product to the cart', async () => {
    const onAddToCart = jest.fn();
    renderIn(<ProductCard product={PRODUCT} onAddToCart={onAddToCart} />);
    await userEvent.click(screen.getByRole('button', { name: 'কার্টে যোগ করুন' }));
    expect(onAddToCart).toHaveBeenCalledWith(PRODUCT);
  });
});

describe('ProductGrid', () => {
  const base = { items: [], loading: false, error: null, page: 1, pageCount: 1, setPage: () => {}, retry: () => {}, onAddToCart: () => {} };

  it('shows a loading state', () => {
    renderIn(<ProductGrid {...base} loading />);
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('shows the products', () => {
    renderIn(<ProductGrid {...base} items={[PRODUCT, { ...PRODUCT, id: 'p-2', name: 'Lentils' }]} />);
    expect(screen.getByText('Miniket Rice 5kg')).toBeInTheDocument();
    expect(screen.getByText('Lentils')).toBeInTheDocument();
  });

  it('says when there are no products', () => {
    renderIn(<ProductGrid {...base} />);
    expect(screen.getByText('এখানে এখনো কোনো পণ্য নেই')).toBeInTheDocument();
  });

  it('shows an error with a retry button', async () => {
    const retry = jest.fn();
    renderIn(<ProductGrid {...base} error={new Error('down')} retry={retry} />);
    expect(screen.getByText('পণ্য লোড করা যায়নি')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(retry).toHaveBeenCalled();
  });

  it('pages through results', async () => {
    const setPage = jest.fn();
    renderIn(<ProductGrid {...base} items={[PRODUCT]} pageCount={3} setPage={setPage} />);
    await userEvent.click(screen.getByRole('button', { name: /page 2/i }));
    expect(setPage).toHaveBeenCalledWith(2);
  });

  it('hides paging for a single page', () => {
    renderIn(<ProductGrid {...base} items={[PRODUCT]} />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});

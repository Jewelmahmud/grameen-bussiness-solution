import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { CartProvider, useCart } from '../CartContext';

const RICE = { id: 'p-1', name: 'Rice', price: 430, image: 'r.jpg', seller: { id: 'b-1', name: 'Karim Store' } };
const DAL = { id: 'p-2', name: 'Dal', price: 120, image: null, seller: { id: 'b-2', name: 'Rahim Store' } };

const wrapper = ({ children }) => (
  <React.StrictMode>
    <CartProvider>{children}</CartProvider>
  </React.StrictMode>
);

beforeEach(() => localStorage.clear());

describe('CartProvider', () => {
  it('adds a product with its seller', async () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => { result.current.addToCart(RICE); });
    expect(result.current.cartItems).toEqual([
      { id: 'p-1', name: 'Rice', price: 430, image: 'r.jpg', sellerId: 'b-1', sellerName: 'Karim Store', quantity: 1 },
    ]);
  });

  it('adding the same product again increases the quantity by exactly one (no state mutation)', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => { result.current.addToCart(RICE); });
    act(() => { result.current.addToCart(RICE); });
    expect(result.current.cartItems).toHaveLength(1);
    expect(result.current.cartItems[0].quantity).toBe(2);
    expect(result.current.cartCount).toBe(2);
  });

  it('totals the cart', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => { result.current.addToCart(RICE, 2); result.current.addToCart(DAL); });
    expect(result.current.getCartTotal()).toBe(980);
  });

  it('keeps the cart across reloads', async () => {
    const first = renderHook(() => useCart(), { wrapper });
    act(() => { first.result.current.addToCart(DAL); });
    first.unmount();
    const second = renderHook(() => useCart(), { wrapper });
    await waitFor(() => expect(second.result.current.cartItems.map((i) => i.id)).toEqual(['p-2']));
  });

  it('drops carts saved by the old demo version (sample products)', async () => {
    localStorage.setItem('cart', JSON.stringify([{ id: 1, name: 'বাসমতি চাল', price: 120, quantity: 1 }]));
    const { result } = renderHook(() => useCart(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.cartItems).toEqual([]);
    expect(localStorage.getItem('cart')).toBeNull();
  });

  it('updates quantity (minimum 1) and removes items', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => { result.current.addToCart(RICE); });
    act(() => { result.current.updateQuantity('p-1', 0); });
    expect(result.current.cartItems[0].quantity).toBe(1);
    act(() => { result.current.removeFromCart('p-1'); });
    expect(result.current.cartItems).toEqual([]);
  });
});

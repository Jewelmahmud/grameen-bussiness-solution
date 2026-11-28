import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { parsePrice } from '../utils/priceUtils';

const CartContext = createContext();

export const useCart = () => useContext(CartContext);

// v1: marketplace products (UUID ids, seller per line). The old 'cart' key held demo products.
const STORAGE_KEY = 'gb.cart.v1';
const LEGACY_KEY = 'cart';

function loadCart() {
  try {
    localStorage.removeItem(LEGACY_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

/**
 * Shopping cart kept in the browser. Each line keeps its seller so the
 * order can later be split per seller when checkout ships.
 */
export const CartProvider = ({ children }) => {
  const [cartItems, setCartItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setCartItems(loadCart());
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (isLoading) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cartItems));
    } catch (e) {
      // Storage full or blocked: the cart still works for this visit.
    }
  }, [cartItems, isLoading]);

  const addToCart = useCallback((product, quantity = 1) => {
    setCartItems((items) => {
      const existing = items.find((item) => item.id === product.id);
      if (existing) {
        return items.map((item) => (item.id === product.id ? { ...item, quantity: item.quantity + quantity } : item));
      }
      return [...items, {
        id: product.id,
        name: product.name,
        price: product.price,
        image: product.image || null,
        sellerId: product.seller ? product.seller.id : null,
        sellerName: product.seller ? product.seller.name : null,
        quantity,
      }];
    });
    return true;
  }, []);

  const removeFromCart = useCallback((productId) => {
    setCartItems((items) => items.filter((item) => item.id !== productId));
  }, []);

  const updateQuantity = useCallback((productId, quantity) => {
    setCartItems((items) => items.map((item) => (
      item.id === productId ? { ...item, quantity: Math.max(1, quantity) } : item
    )));
  }, []);

  const clearCart = useCallback(() => setCartItems([]), []);

  const getCartTotal = useCallback(() => cartItems.reduce(
    (total, item) => total + parsePrice(item.price) * (parseInt(item.quantity, 10) || 0), 0,
  ), [cartItems]);

  const cartCount = cartItems.reduce((total, item) => total + item.quantity, 0);

  const value = useMemo(() => ({
    cartItems, cartCount, isLoading, addToCart, removeFromCart, updateQuantity, clearCart, getCartTotal,
  }), [cartItems, cartCount, isLoading, addToCart, removeFromCart, updateQuantity, clearCart, getCartTotal]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

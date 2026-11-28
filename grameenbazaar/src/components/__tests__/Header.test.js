import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import Header from '../Header';
import { ProtectedRoute } from '../ProtectedRoute';
import { AuthProvider } from '../../contexts/AuthContext';
import { CartProvider } from '../../contexts/CartContext';
import { createSessionStore } from '../../api/session';

const mockOpenAuthPopup = jest.fn();
jest.mock('../../contexts/AuthPopupContext', () => ({ useAuthPopup: () => ({ openAuthPopup: mockOpenAuthPopup }) }));
jest.mock('../LocationSelectionPopup', () => () => null);
jest.mock('../../contexts/LocationContext', () => ({
  useLocation: () => ({
    getFormattedLocation: () => 'location',
    getShortFormattedLocation: () => 'location',
    userLocation: null,
    updateLocation: () => {},
  }),
}));

const USER = { id: 'u-1', firstName: 'Rahima', phone: '01712345678' };
const TOKENS = { accessToken: 'acc', refreshToken: 'ref', expiresIn: 900 };

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

const Address = () => <div data-testid="address">{useLocation().pathname}</div>;

function renderHeader({ path = '/about', signedIn = false } = {}) {
  const store = createSessionStore(memoryStorage());
  if (signedIn) store.save(TOKENS, USER);
  const gilab = { logout: jest.fn().mockResolvedValue({ success: true }), refresh: jest.fn() };
  render(
    <AuthProvider gilab={gilab} store={store}>
      <CartProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/customer/dashboard" element={<ProtectedRoute><Header /></ProtectedRoute>} />
            <Route path="*" element={<Header />} />
          </Routes>
          <Address />
        </MemoryRouter>
      </CartProvider>
    </AuthProvider>,
  );
  return { gilab, store, user: userEvent.setup() };
}

const openProfileMenu = async (user) => {
  await user.click(await screen.findByRole('button', { name: 'account of current user' }));
};
const menuItem = (name) => screen.queryByRole('menuitem', { name });

beforeEach(() => {
  localStorage.clear();
  mockOpenAuthPopup.mockClear();
});

describe('header profile menu', () => {
  it('offers login and register, and no logout, to a visitor', async () => {
    const { user } = renderHeader();
    await openProfileMenu(user);
    expect(menuItem('Login')).toBeInTheDocument();
    expect(menuItem('Register')).toBeInTheDocument();
    expect(menuItem('Logout')).not.toBeInTheDocument();
  });

  it('offers logout instead of login and register to a signed-in shopper', async () => {
    const { user } = renderHeader({ signedIn: true });
    await openProfileMenu(user);
    expect(menuItem('Logout')).toBeInTheDocument();
    expect(menuItem('My Account')).toBeInTheDocument();
    expect(menuItem('Login')).not.toBeInTheDocument();
    expect(menuItem('Register')).not.toBeInTheDocument();
  });

  it('logs the shopper out', async () => {
    const { user, gilab, store } = renderHeader({ signedIn: true });
    await openProfileMenu(user);
    await user.click(menuItem('Logout'));
    await waitFor(() => expect(gilab.logout).toHaveBeenCalledWith({ accessToken: 'acc', refreshToken: 'ref' }));
    expect(store.get()).toBeNull();
    await openProfileMenu(user);
    expect(menuItem('Login')).toBeInTheDocument();
  });

  it('leaves the account page for the home page without asking to log in again', async () => {
    const { user } = renderHeader({ path: '/customer/dashboard', signedIn: true });
    await openProfileMenu(user);
    await user.click(menuItem('Logout'));
    await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent(/^\/$/));
    expect(mockOpenAuthPopup).not.toHaveBeenCalled();
  });

  it('shows logout in the chosen language', async () => {
    localStorage.setItem('preferredLanguage', 'bn');
    const { user } = renderHeader({ signedIn: true });
    await openProfileMenu(user);
    expect(menuItem('লগআউট')).toBeInTheDocument();
  });
});

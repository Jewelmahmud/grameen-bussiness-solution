import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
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

describe('header top bar', () => {
  it('speaks Bangla by default, like the rest of the storefront', async () => {
    const { user } = renderHeader();
    await openProfileMenu(user);
    expect(menuItem('লগইন')).toBeInTheDocument();
  });

  it('shows no placeholder phone or email and no link to the hidden contact page', () => {
    renderHeader();
    expect(document.body.textContent).not.toMatch(/1234\s?567890|@grameenbazar\.com/);
    expect(screen.queryAllByRole('link').filter((a) => a.getAttribute('href') === '/contact')).toEqual([]);
  });
});

describe('header profile menu', () => {
  beforeEach(() => localStorage.setItem('preferredLanguage', 'en'));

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

describe('header bazar nav menu', () => {
  it('shows "বাজার" after every menu item in Bangla', () => {
    localStorage.setItem('preferredLanguage', 'bn');
    renderHeader();
    const nav = screen.getByTestId('header-nav-scroll');
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(14);
    for (const link of links) {
      expect(link.textContent.trim()).toMatch(/বাজার$/);
    }
  });

  it('shows "Bazar" after every menu item in English', () => {
    localStorage.setItem('preferredLanguage', 'en');
    renderHeader();
    const nav = screen.getByTestId('header-nav-scroll');
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(14);
    for (const link of links) {
      expect(link.textContent.trim()).toMatch(/Bazar$/);
    }
  });

  it('slides horizontally when dragged with mouse and suppresses accidental link clicks', () => {
    localStorage.setItem('preferredLanguage', 'en');
    renderHeader({ path: '/about' });
    const nav = screen.getByTestId('header-nav-scroll');
    nav.scrollLeft = 100;

    fireEvent.mouseDown(nav, { button: 0, pageX: 300 });
    fireEvent.mouseMove(nav, { pageX: 220 });
    expect(nav.scrollLeft).toBe(180);

    const [firstLink] = within(nav).getAllByRole('link');
    fireEvent.mouseUp(nav);
    fireEvent.click(firstLink);
    expect(screen.getByTestId('address')).toHaveTextContent('/about');
  });

  it('still navigates when a menu item is clicked without dragging', () => {
    localStorage.setItem('preferredLanguage', 'en');
    renderHeader({ path: '/about' });
    const nav = screen.getByTestId('header-nav-scroll');
    const [firstLink] = within(nav).getAllByRole('link');

    fireEvent.mouseDown(nav, { button: 0, pageX: 300 });
    fireEvent.mouseUp(nav);
    fireEvent.click(firstLink);
    expect(screen.getByTestId('address')).toHaveTextContent('/daily-bazar');
  });
});

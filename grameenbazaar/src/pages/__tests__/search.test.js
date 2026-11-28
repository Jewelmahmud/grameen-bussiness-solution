import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { CartProvider } from '../../contexts/CartContext';
import Header from '../../components/Header';
import Home from '../Home';
import SearchPage from '../SearchPage';

jest.mock('../../components/Footer', () => () => null);
jest.mock('../../components/LocationSelectionPopup', () => () => null);
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
jest.mock('../../contexts/AuthPopupContext', () => ({ useAuthPopup: () => ({ openAuthPopup: () => {} }) }));
jest.mock('../../contexts/LocationContext', () => ({
  useLocation: () => ({
    getFormattedLocation: () => 'location',
    getShortFormattedLocation: () => 'location',
    userLocation: null,
    updateLocation: () => {},
  }),
}));
// Swiper ships ES modules only, which this Jest cannot load.
jest.mock('swiper/react', () => ({ Swiper: () => null, SwiperSlide: () => null }), { virtual: true });
jest.mock('swiper/modules', () => ({}), { virtual: true });
jest.mock('swiper/css', () => ({}), { virtual: true });
jest.mock('swiper/css/navigation', () => ({}), { virtual: true });
jest.mock('swiper/css/pagination', () => ({}), { virtual: true });

const listResult = (items) => ({ items, total: items.length, page: 1, limit: 20 });
const fakeApi = () => ({ listProducts: jest.fn().mockResolvedValue(listResult([])) });

/** Shows the current address, and goes back like the browser button. */
const Address = () => {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <div data-testid="address">{location.pathname + location.search}</div>
      <button type="button" onClick={() => navigate(-1)}>browser back</button>
    </>
  );
};

function renderAt(path, element) {
  return render(
    <CartProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="*" element={element} />
        </Routes>
        <Address />
      </MemoryRouter>
    </CartProvider>,
  );
}

const address = () => screen.getByTestId('address').textContent;

beforeEach(() => localStorage.clear());

describe('home page search', () => {
  const heroSearch = () => within(screen.getByRole('search'));

  it('opens the search results when Enter is pressed', async () => {
    renderAt('/', <Home />);
    await userEvent.type(heroSearch().getByRole('searchbox'), 'miniket rice{enter}');
    expect(address()).toBe('/search?q=miniket%20rice');
  });

  it('opens the search results from the search button', async () => {
    renderAt('/', <Home />);
    await userEvent.type(heroSearch().getByRole('searchbox'), '  চাল & ডাল ');
    await userEvent.click(heroSearch().getByRole('button', { name: 'খুঁজুন' }));
    expect(address()).toBe(`/search?q=${encodeURIComponent('চাল & ডাল')}`);
  });

  it('stays on the home page when nothing is typed', async () => {
    renderAt('/', <Home />);
    await userEvent.type(heroSearch().getByRole('searchbox'), '   {enter}');
    expect(address()).toBe('/');
  });
});

describe('header search', () => {
  it.each(['/about', '/cart', '/food-bazar'])('opens the search page from %s', async (path) => {
    renderAt(path, <Header />);
    await userEvent.click(screen.getByRole('button', { name: 'search' }));
    expect(address()).toBe('/search');
  });

  it('is not repeated on the search page, which has its own box', () => {
    renderAt('/search', <Header />);
    expect(screen.queryByRole('button', { name: 'search' })).not.toBeInTheDocument();
  });
});

describe('search page box', () => {
  const box = () => screen.getByRole('searchbox', { name: 'পণ্য খুঁজুন' });
  const renderSearch = (path, api) => renderAt(path, <SearchPage api={api} />);

  it('searches for what the shopper types and puts it in the address', async () => {
    const api = fakeApi();
    renderSearch('/search', api);
    await userEvent.type(box(), 'mango{enter}');
    await waitFor(() => expect(api.listProducts).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'mango' })));
    expect(address()).toBe('/search?q=mango');
  });

  it('shows the words from the address, also after going back', async () => {
    const api = fakeApi();
    renderSearch('/search?query=rice', api);
    expect(box()).toHaveValue('rice');
    await userEvent.clear(box());
    await userEvent.type(box(), 'mango{enter}');
    expect(box()).toHaveValue('mango');
    await userEvent.click(screen.getByRole('button', { name: 'browser back' }));
    expect(box()).toHaveValue('rice');
  });

  it('applies typed words and price filters together', async () => {
    const api = fakeApi();
    renderSearch('/search', api);
    await userEvent.type(screen.getByLabelText('সর্বোচ্চ মূল্য (৳)'), '500');
    await userEvent.type(box(), 'rice');
    await userEvent.click(screen.getByRole('button', { name: 'ফিল্টার করুন' }));
    await waitFor(() => expect(api.listProducts).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: 'rice', maxPrice: '500' }),
    ));
  });
});

import React from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../../locales';
import { LandingHeader, LANDING_NAV } from '../LandingChrome';

/** Answers MUI's min-width / max-width queries as a screen this wide would. */
const setScreenWidth = (width) => {
  window.matchMedia = (query) => {
    const min = /min-width:\s*([\d.]+)px/.exec(query);
    const max = /max-width:\s*([\d.]+)px/.exec(query);
    return {
      matches: (!min || width >= Number(min[1])) && (!max || width <= Number(max[1])),
      media: query,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  };
};

const renderHeader = (width) => {
  setScreenWidth(width);
  render(
    <MemoryRouter>
      <LandingHeader />
    </MemoryRouter>
  );
};

const bar = () => within(screen.getByRole('banner'));

describe('LandingHeader', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('bn');
  });

  afterEach(() => {
    delete window.matchMedia;
  });

  test.each([1200, 1440, 1920])('lists the whole menu in the bar at %ipx', (width) => {
    renderHeader(width);

    expect(within(bar().getByRole('navigation')).getAllByRole('link')).toHaveLength(LANDING_NAV.length);
    expect(bar().queryByRole('button', { name: 'মেনু' })).not.toBeInTheDocument();
    expect(bar().getByRole('link', { name: 'লগইন' })).toBeInTheDocument();
  });

  // The seven menu items, language switch and buttons need about 1150px.
  test.each([900, 1024, 1199])('folds the menu away at %ipx but keeps sign-in in the bar', (width) => {
    renderHeader(width);

    expect(bar().queryByRole('navigation')).not.toBeInTheDocument();
    expect(bar().getByRole('button', { name: 'মেনু' })).toBeInTheDocument();
    expect(bar().getByRole('link', { name: 'লগইন' })).toBeInTheDocument();
    expect(bar().getByRole('link', { name: 'ফ্রি অ্যাকাউন্ট খুলুন' })).toBeInTheDocument();
    expect(bar().getByTestId('landing-lang-toggle')).toBeInTheDocument();
  });

  test('shows only the language switch and the menu button on a phone', () => {
    renderHeader(375);

    expect(bar().queryByRole('navigation')).not.toBeInTheDocument();
    expect(bar().queryByRole('link', { name: 'লগইন' })).not.toBeInTheDocument();
    expect(bar().getByTestId('landing-lang-toggle')).toBeInTheDocument();
    expect(bar().getByRole('button', { name: 'মেনু' })).toBeInTheDocument();
  });

  test('opens every menu item from the menu button', () => {
    renderHeader(1024);

    fireEvent.click(bar().getByRole('button', { name: 'মেনু' }));

    const menu = within(screen.getByRole('presentation'));
    ['সমস্যা ও সমাধান', 'মূল্য', 'হার্ডওয়্যার', 'ডাউনলোড', 'প্রশ্নোত্তর', 'লগইন'].forEach((name) => {
      expect(menu.getByRole('link', { name })).toBeInTheDocument();
    });
  });
});

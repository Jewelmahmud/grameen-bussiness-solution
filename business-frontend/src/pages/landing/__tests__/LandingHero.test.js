import React from 'react';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../../locales';
import LandingPage from '../LandingPage';

// The page is rendered without a server or a database.
jest.mock('../../../services/planService', () => ({
  planService: { fetchPlans: () => new Promise(() => {}) },
}));
jest.mock('../../../industry/industryApi', () => ({
  fetchIndustries: () => new Promise(() => {}),
}));
jest.mock('animejs', () => ({
  animate: () => ({ pause: () => {} }),
  stagger: () => 0,
  remove: () => {},
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>
  );

describe('Landing hero', () => {
  beforeAll(() => {
    window.IntersectionObserver = class {
      observe() {}

      unobserve() {}

      disconnect() {}
    };
  });

  beforeEach(async () => {
    await i18n.changeLanguage('bn');
  });

  afterAll(async () => {
    await i18n.changeLanguage('bn');
  });

  test('says that one app controls every part of the business', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('পুরো ব্যবসার নিয়ন্ত্রণ এক অ্যাপেই');
    expect(
      screen.getByText(/দোকান, গুদাম, শাখা দোকান, আপনার ই-কমার্স আর গ্রামীণবাজার স্টোর/)
    ).toHaveTextContent('গ্রামীণ বিজনেস সল্যুশন অ্যাপ');
    expect(screen.getByTestId('hero-control-hub')).toBeInTheDocument();
    expect(screen.getByTestId('hero-bottom-vector')).toBeInTheDocument();
  });

  test('says the same in English', async () => {
    renderPage();

    await act(async () => {
      await i18n.changeLanguage('en');
    });

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Control it all from one app');
    expect(
      screen.getByText(/shop, warehouse, branch shops, e-commerce and Grameen Bazaar store/i)
    ).toHaveTextContent('Grameen Business Solution app');
  });
});

import React from 'react';
import { render, screen, within, fireEvent, act } from '@testing-library/react';
import i18n from '../../../locales';
import HeroControlHub, { ROTATE_MS } from '../HeroControlHub';

const NAMES = ['দোকান', 'গুদাম', 'শাখা দোকান', 'ই-কমার্স', 'গ্রামীণবাজার স্টোর'];

const channelButtons = () => screen.getAllByRole('button');
const appScreen = () => screen.getByTestId('hub-app-screen');
const activeName = () =>
  within(appScreen()).getByTestId('hub-active-name').textContent;
const advance = (steps = 1) => {
  for (let i = 0; i < steps; i += 1) {
    act(() => {
      jest.advanceTimersByTime(ROTATE_MS);
    });
  }
};

const preferReducedMotion = (matches) => {
  window.matchMedia = (query) => ({
    matches: matches && query.includes('prefers-reduced-motion'),
    media: query,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  });
};

describe('HeroControlHub', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    preferReducedMotion(false);
    await i18n.changeLanguage('bn');
  });

  afterEach(() => {
    jest.useRealTimers();
    delete window.matchMedia;
  });

  test('offers one control for each of the five parts of the business', () => {
    render(<HeroControlHub />);

    const buttons = channelButtons();
    expect(buttons).toHaveLength(NAMES.length);
    NAMES.forEach((name, i) => {
      expect(within(buttons[i]).getByText(name)).toBeInTheDocument();
    });
  });

  test('shows the shop in the app first', () => {
    render(<HeroControlHub />);

    expect(activeName()).toBe('দোকান');
    expect(channelButtons()[0]).toHaveAttribute('aria-pressed', 'true');
    expect(within(appScreen()).getByText('নতুন বিল করুন')).toBeInTheDocument();
  });

  test('opens the chosen part in the app', () => {
    render(<HeroControlHub />);

    fireEvent.click(channelButtons()[1]);

    expect(activeName()).toBe('গুদাম');
    expect(within(appScreen()).getByText('স্টক ট্রান্সফার করুন')).toBeInTheDocument();
    expect(channelButtons()[1]).toHaveAttribute('aria-pressed', 'true');
    expect(channelButtons()[0]).toHaveAttribute('aria-pressed', 'false');
  });

  test('walks through all five parts and starts over', () => {
    render(<HeroControlHub />);

    const seen = [activeName()];
    for (let i = 0; i < NAMES.length; i += 1) {
      advance();
      seen.push(activeName());
    }

    expect(seen).toEqual([...NAMES, NAMES[0]]);
  });

  test('waits while the visitor is pointing at it', () => {
    render(<HeroControlHub />);
    const hub = screen.getByTestId('hero-control-hub');

    fireEvent.mouseEnter(hub);
    advance(2);
    expect(activeName()).toBe('দোকান');

    fireEvent.mouseLeave(hub);
    advance();
    expect(activeName()).toBe('গুদাম');
  });

  test('stays on the part the visitor chose', () => {
    render(<HeroControlHub />);

    fireEvent.click(channelButtons()[4]);
    advance(3);

    expect(activeName()).toBe('গ্রামীণবাজার স্টোর');
  });

  test('does not move by itself for visitors who prefer reduced motion', () => {
    preferReducedMotion(true);
    render(<HeroControlHub />);

    advance(3);

    expect(activeName()).toBe('দোকান');
  });

  test('marks its figures as sample data', () => {
    render(<HeroControlHub />);

    expect(screen.getByText('নমুনা তথ্য')).toBeInTheDocument();
  });

  test('speaks English when the page is in English', async () => {
    await i18n.changeLanguage('en');
    render(<HeroControlHub />);

    ['Shop', 'Warehouse', 'Branch Shops', 'E-commerce', 'Grameen Bazaar Store'].forEach((name, i) => {
      expect(within(channelButtons()[i]).getByText(name)).toBeInTheDocument();
    });
    await act(async () => {
      await i18n.changeLanguage('bn');
    });
  });
});

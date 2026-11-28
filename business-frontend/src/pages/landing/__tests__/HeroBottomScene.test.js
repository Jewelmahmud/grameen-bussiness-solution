/* The scene is a decorative SVG with no roles or text alternatives, so these
   tests inspect its nodes directly. */
/* eslint-disable testing-library/no-node-access, testing-library/render-result-naming-convention */
import React from 'react';
import { render, screen, act } from '@testing-library/react';
import i18n from '../../../locales';
import HeroBottomScene from '../HeroBottomScene';

const SCENE_WIDTH = 1600;
const ZONES = ['warehouse', 'logistics', 'shops', 'pos', 'bazaar'];

const renderScene = () => {
  render(<HeroBottomScene />);
  return screen.getByTestId('hero-bottom-vector');
};

const zoneX = (el) => Number(/translate\(\s*(-?[\d.]+)/.exec(el.getAttribute('transform'))[1]);

describe('HeroBottomScene', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('bn');
  });

  afterAll(async () => {
    await i18n.changeLanguage('bn');
  });

  test('is a decorative illustration hidden from screen readers', () => {
    expect(renderScene()).toHaveAttribute('aria-hidden', 'true');
  });

  test('shows the five business zones in order from the left edge to the right edge', () => {
    const root = renderScene();
    const zones = Array.from(root.querySelectorAll('[data-zone]'));

    expect(zones.map((z) => z.getAttribute('data-zone'))).toEqual(ZONES);

    const xs = zones.map(zoneX);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(xs[0]).toBeLessThan(SCENE_WIDTH * 0.05);
    expect(xs[xs.length - 1]).toBeGreaterThan(SCENE_WIDTH * 0.7);
  });

  test('paints the road across the whole scene width', () => {
    const root = renderScene();

    expect(root.querySelector('svg')).toHaveAttribute('viewBox', `0 0 ${SCENE_WIDTH} 300`);
    expect(root.querySelector('[data-part="road"]')).toHaveAttribute('width', String(SCENE_WIDTH));
  });

  test('drives delivery vehicles in both directions along the road', () => {
    const root = renderScene();
    const vehicles = Array.from(root.querySelectorAll('[data-vehicle]'));

    expect(vehicles.map((v) => v.getAttribute('data-vehicle')).sort()).toEqual(
      ['cng', 'cycle-van', 'delivery-truck', 'parcel-bike']
    );
    expect(new Set(vehicles.map((v) => v.getAttribute('data-direction')))).toEqual(
      new Set(['east', 'west'])
    );
  });

  // A CSS transform animation replaces an element's SVG `transform` attribute,
  // which drops the element at x=0 and piles the scene up on the left.
  test('never animates an element that is positioned with a transform attribute', () => {
    const root = renderScene();
    const animated = Array.from(root.querySelectorAll('[class*="hs-"]'));

    expect(animated.length).toBeGreaterThan(20);
    const clashes = animated
      .filter((el) => el.hasAttribute('transform'))
      .map((el) => el.getAttribute('class'));
    expect(clashes).toEqual([]);
  });

  test('stops the motion for visitors who prefer reduced motion', () => {
    renderScene();
    // Emotion writes rules through the CSSOM here, so the style tags are empty.
    const css = Array.from(document.styleSheets)
      .flatMap((sheet) => Array.from(sheet.cssRules))
      .map((rule) => rule.cssText)
      .join('\n');

    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
  });

  test('writes the signboards in the selected language', async () => {
    const root = renderScene();

    ['গুদাম', 'মুদি দোকান', 'চায়ের দোকান', 'গ্রামীণবাজার'].forEach((sign) => {
      expect(root).toHaveTextContent(sign);
    });

    await act(async () => {
      await i18n.changeLanguage('en');
    });

    ['Warehouse', 'Grocery', 'Tea Stall', 'Grameen Bazaar'].forEach((sign) => {
      expect(root).toHaveTextContent(sign);
    });
    expect(root).not.toHaveTextContent('মুদি দোকান');
  });
});

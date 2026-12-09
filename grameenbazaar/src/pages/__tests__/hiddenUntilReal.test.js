/**
 * Owner, 2026-12-08: hide the forms that only pretended to send (contact, careers, business account,
 * emergency orders, password recovery) and the placeholder phone / email / address until real ones
 * are given; the delivery policy must state what the server charges (৳60 per seller, no COD fee).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { isPageAvailable, CONTACT, FEATURES } from '../../config/siteInfo';
import { RADIO_SONGS } from '../../components/MusicPlayer';
import { HOME_PARTNERS } from '../Home';
import Footer from '../../components/Footer';
import About from '../About';
import Help from '../Help';
import DeliveryPolicy from '../DeliveryPolicy';
import PrivacyPolicy from '../PrivacyPolicy';
import MarketplacePolicy from '../MarketplacePolicy';
import ReturnPolicy from '../ReturnPolicy';

const fs = require('fs');
const path = require('path');

jest.mock('../../components/Header', () => () => null);

const PLACEHOLDER = /1234\s?567890|#123|@grameenbazar\.com/;
const HIDDEN_HREF = /^\/(contact|career|business)(\/|$)/;

const renderPage = (el) => render(<MemoryRouter>{el}</MemoryRouter>);
const hiddenLinks = () =>
  screen.queryAllByRole('link').map((a) => a.getAttribute('href') || '').filter((h) => HIDDEN_HREF.test(h));

beforeEach(() => localStorage.clear());

describe('site info', () => {
  it('hides the form-only pages and everything under them', () => {
    expect(isPageAvailable('/contact')).toBe(false);
    expect(isPageAvailable('/career')).toBe(false);
    expect(isPageAvailable('/career/job/3')).toBe(false);
    expect(isPageAvailable('/business/')).toBe(false);
    expect(isPageAvailable('/help')).toBe(true);
    expect(isPageAvailable('/business-news')).toBe(true);
  });

  it('has no contact details and no fake features until the owner gives them', () => {
    expect(Object.values(CONTACT).every((v) => v === null)).toBe(true);
    expect(FEATURES).toEqual({ emergencyOrders: false, passwordRecovery: false });
  });
});

describe.each([
  ['Footer', <Footer />],
  ['About', <About />],
  ['Help', <Help />],
  ['DeliveryPolicy', <DeliveryPolicy />],
  ['PrivacyPolicy', <PrivacyPolicy />],
  ['MarketplacePolicy', <MarketplacePolicy />],
  ['ReturnPolicy', <ReturnPolicy />],
])('%s', (_name, element) => {
  it('links to no hidden page and shows no placeholder contact', () => {
    const { container } = renderPage(element);
    expect(hiddenLinks()).toEqual([]);
    expect(container.textContent).not.toMatch(PLACEHOLDER);
  });
});

describe('Help', () => {
  it('offers no live chat, phone or email support that does not exist', () => {
    renderPage(<Help />);
    expect(screen.queryByText('লাইভ চ্যাট')).not.toBeInTheDocument();
    expect(screen.queryByText('সরাসরি সাহায্য পান')).not.toBeInTheDocument();
  });
});

describe('DeliveryPolicy', () => {
  it('states the flat ৳60 per seller the server charges, with no COD fee', () => {
    const { container } = renderPage(<DeliveryPolicy />);
    const text = container.textContent;
    expect(text).toMatch(/৬০ টাকা/);
    expect(text).not.toMatch(/১৫ টাকা|২০-৪০|৫০-১০০|১০০-২৫০|১০-৩০|৩০-৬০|৬০-৮০|৮০-১০০|১০০-১৫০/);
    expect(text).not.toMatch(/অতিরিক্ত চার্জ প্রযোজ্য|যাতায়াত খরচ ভিত্তিক চার্জ/);
  });
});

describe('MusicPlayer', () => {
  it('plays files that exist in public/radio', () => {
    const publicDir = path.join(__dirname, '..', '..', '..', 'public');
    expect(RADIO_SONGS.length).toBeGreaterThan(0);
    RADIO_SONGS.forEach((song) => expect(fs.existsSync(path.join(publicDir, song.src))).toBe(true));
  });
});

describe('Home partners', () => {
  it('each partner has its own id', () => {
    const ids = HOME_PARTNERS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

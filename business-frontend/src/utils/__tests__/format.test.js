import { formatDate, formatMoney, formatNumber, localDigits } from '../format';

afterEach(() => localStorage.clear());

describe('Bangla is the default', () => {
  it('writes money with Bangla digits and lakh grouping', () => {
    expect(formatMoney(125000.5)).toBe('৳১,২৫,০০০.৫');
    expect(formatMoney(-40)).toBe('-৳৪০');
    expect(formatMoney(undefined)).toBe('৳০');
    expect(formatMoney('abc')).toBe('৳০');
  });

  it('keeps two decimals at most for money, three for quantities', () => {
    expect(formatMoney(10.456)).toBe('৳১০.৪৬');
    expect(formatNumber(1.2345)).toBe('১.২৩৫');
  });

  it('can force two decimals for printed documents', () => {
    expect(formatMoney(1250, { decimals: 2 })).toBe('৳১,২৫০.০০');
  });

  it('writes a plain date as day/month/year without shifting it', () => {
    expect(formatDate('2026-11-28')).toBe('২৮/১১/২০২৬');
    expect(formatDate('2026-01-05')).toBe('০৫/০১/২০২৬');
  });

  it('writes a timestamp as its date on this device', () => {
    const local = new Date(2026, 0, 5, 23, 30);
    expect(formatDate(local.toISOString())).toBe('০৫/০১/২০২৬');
    expect(formatDate(local)).toBe('০৫/০১/২০২৬');
  });

  it('writes nothing for no date and leaves unreadable text alone', () => {
    expect(formatDate(null)).toBe('');
    expect(formatDate('')).toBe('');
    expect(formatDate('শীঘ্রই')).toBe('শীঘ্রই');
  });

  it('turns the digits of a document number into Bangla only when asked', () => {
    expect(localDigits('3 টি')).toBe('৩ টি');
  });
});

describe('English chosen', () => {
  beforeEach(() => localStorage.setItem('preferredLanguage', 'en'));

  it('writes money, numbers and dates with English digits', () => {
    expect(formatMoney(125000.5)).toBe('৳1,25,000.5');
    expect(formatNumber(1200)).toBe('1,200');
    expect(formatDate('2026-11-28')).toBe('28/11/2026');
    expect(localDigits('3 টি')).toBe('3 টি');
  });

  it('follows a change of language without reloading', () => {
    expect(formatMoney(5)).toBe('৳5');
    localStorage.setItem('preferredLanguage', 'bn');
    expect(formatMoney(5)).toBe('৳৫');
  });
});

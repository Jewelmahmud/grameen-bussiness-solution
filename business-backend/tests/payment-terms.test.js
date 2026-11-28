const { parseTermDays, resolveDueDate } = require('../src/finance/paymentTerms');

const bad = expect.objectContaining({ statusCode: 400 });

describe('parseTermDays', () => {
  it('reads a term: absent, cleared, or whole days from 0 to 365', () => {
    expect(parseTermDays(undefined)).toBeUndefined();
    expect(parseTermDays('')).toBeNull();
    expect(parseTermDays(null)).toBeNull();
    expect(parseTermDays('15')).toBe(15);
    expect(parseTermDays(0)).toBe(0);
    expect(parseTermDays(365)).toBe(365);
  });

  it.each([15.5, -1, 366, 'abc', true, []])('refuses term %p instead of rounding it', (value) => {
    expect(() => parseTermDays(value)).toThrow(bad);
  });
});

describe('resolveDueDate', () => {
  const from = '2026-02-20';

  it('counts the term from the sale / purchase date', () => {
    expect(resolveDueDate({ from, termDays: 15 })).toBe('2026-03-07');
    expect(resolveDueDate({ from, termDays: 0 })).toBe(from);
    expect(resolveDueDate({ from, given: '', termDays: 5 })).toBe('2026-02-25');
  });

  it('has no due date without a given date or a term', () => {
    expect(resolveDueDate({ from, termDays: null })).toBeNull();
    expect(resolveDueDate({ from })).toBeNull();
  });

  it('lets a given date win over the term, including the sale day itself', () => {
    expect(resolveDueDate({ from, given: '2026-02-20', termDays: 30 })).toBe('2026-02-20');
    expect(resolveDueDate({ from, given: '2026-04-01', termDays: 1 })).toBe('2026-04-01');
  });

  it.each(['2026-02-19', '2026-02-30', 'tomorrow'])('refuses due date %s', (given) => {
    expect(() => resolveDueDate({ from, given })).toThrow(bad);
  });
});

import { renderHook, waitFor } from '@testing-library/react';
import useAddressLevels from '../useAddressLevels';
import { fetchCountries, fetchChildren } from '../locationApi';

jest.mock('../locationApi', () => ({
  fetchCountries: jest.fn(),
  fetchChildren: jest.fn(),
  sortByName: (rows) => [...rows].sort((a, b) => String(a.name_en).localeCompare(String(b.name_en))),
}));

const loc = (id, name) => ({ id, name_en: name, name_bn: name });

beforeEach(() => {
  jest.resetAllMocks();
  fetchCountries.mockResolvedValue([{ countryCode: 'BD', countryName: 'Bangladesh' }]);
  fetchChildren.mockImplementation(async ({ parentId }) => {
    const tree = {
      '': [loc(2, 'Dhaka'), loc(1, 'Barishal')],
      1: [loc(10, 'Barguna')],
      10: [loc(100, 'Amtali')],
      100: [loc(1000, 'Atharogachia')],
      1000: [loc(10000, 'Ward 1')],
    };
    return tree[parentId] || [];
  });
});

const render = (props) => renderHook((p) => useAddressLevels(p), { initialProps: props });

describe('useAddressLevels', () => {
  it('loads the countries once on mount', async () => {
    const { result } = render({ countryCode: '', parentIds: ['', '', '', ''] });
    await waitFor(() => expect(result.current.countries).toHaveLength(1));
    expect(fetchCountries).toHaveBeenCalledTimes(1);
    expect(fetchChildren).not.toHaveBeenCalled();
  });

  it('loads the top level for a country, sorted by name', async () => {
    const { result } = render({ countryCode: 'BD', parentIds: ['', '', '', ''] });
    await waitFor(() => expect(result.current.options[0]).toHaveLength(2));
    expect(result.current.options[0].map((d) => d.name_en)).toEqual(['Barishal', 'Dhaka']);
    expect(fetchChildren).toHaveBeenCalledWith({ countryCode: 'BD', parentId: '' });
  });

  it('loads each level from the one above it', async () => {
    const { result } = render({ countryCode: 'BD', parentIds: [1, 10, 100, 1000] });
    await waitFor(() => expect(result.current.options[4]).toHaveLength(1));
    expect(result.current.options[1][0].name_en).toBe('Barguna');
    expect(result.current.options[2][0].name_en).toBe('Amtali');
    expect(result.current.options[3][0].name_en).toBe('Atharogachia');
    expect(fetchChildren).toHaveBeenCalledWith({ countryCode: 'BD', parentId: 1000 });
  });

  it('clears the levels below when a parent is cleared', async () => {
    const { result, rerender } = render({ countryCode: 'BD', parentIds: [1, 10, '', ''] });
    await waitFor(() => expect(result.current.options[2]).toHaveLength(1));
    rerender({ countryCode: 'BD', parentIds: [1, '', '', ''] });
    await waitFor(() => expect(result.current.options[2]).toHaveLength(0));
    expect(result.current.options[1]).toHaveLength(1);
    expect(result.current.options[3]).toHaveLength(0);
  });

  it('does not reload the upper levels when a lower one is chosen', async () => {
    const { result, rerender } = render({ countryCode: 'BD', parentIds: ['', '', '', ''] });
    await waitFor(() => expect(result.current.options[0]).toHaveLength(2));
    rerender({ countryCode: 'BD', parentIds: [1, '', '', ''] });
    await waitFor(() => expect(result.current.options[1]).toHaveLength(1));
    rerender({ countryCode: 'BD', parentIds: [1, 10, '', ''] });
    await waitFor(() => expect(result.current.options[2]).toHaveLength(1));
    expect(fetchChildren).toHaveBeenCalledTimes(3);
  });

  it('clears everything when the country is cleared', async () => {
    const { result, rerender } = render({ countryCode: 'BD', parentIds: ['', '', '', ''] });
    await waitFor(() => expect(result.current.options[0]).toHaveLength(2));
    rerender({ countryCode: '', parentIds: ['', '', '', ''] });
    await waitFor(() => expect(result.current.options[0]).toHaveLength(0));
  });

  it('reports a failure instead of showing silently empty lists', async () => {
    fetchChildren.mockRejectedValue(new Error('network'));
    const { result } = render({ countryCode: 'BD', parentIds: ['', '', '', ''] });
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.options[0]).toEqual([]);
  });

  it('reports a country with no address data as loaded and empty', async () => {
    fetchChildren.mockResolvedValue([]);
    const { result } = render({ countryCode: 'BD', parentIds: ['', '', '', ''] });
    await waitFor(() => expect(result.current.loading[0]).toBe(false));
    expect(result.current.options[0]).toEqual([]);
    expect(result.current.error).toBe('');
    expect(result.current.loaded[0]).toBe(true);
  });

  it('ignores a slow answer for a country the user already left', async () => {
    let release;
    fetchChildren.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const { result, rerender } = render({ countryCode: 'BD', parentIds: ['', '', '', ''] });
    rerender({ countryCode: '', parentIds: ['', '', '', ''] });
    release([loc(9, 'Late')]);
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.options[0]).toEqual([]);
  });
});

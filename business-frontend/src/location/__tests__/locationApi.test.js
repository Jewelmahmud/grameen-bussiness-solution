import axios from 'axios';
import { fetchCountries, fetchChildren, sortByName, addressBaseUrl } from '../locationApi';

jest.mock('axios');

const OLD_ENV = process.env;
beforeEach(() => {
  jest.resetAllMocks();
  process.env = { ...OLD_ENV };
  process.env.REACT_APP_API_BASE_AUTHSERVER_URL_STAGING = 'http://localhost:5001/api/v1/';
});
afterAll(() => { process.env = OLD_ENV; });

describe('addressBaseUrl', () => {
  it('uses the auth server by default, without a trailing slash', () => {
    expect(addressBaseUrl()).toBe('http://localhost:5001/api/v1');
  });
});

describe('fetchCountries', () => {
  it('reads the public countries list, with no login header', async () => {
    axios.get.mockResolvedValue({ data: { success: true, data: [{ countryCode: 'BD' }] } });
    expect(await fetchCountries()).toEqual([{ countryCode: 'BD' }]);
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/v1/locations/countries');
  });

  it('returns an empty list when the server has none', async () => {
    axios.get.mockResolvedValue({ data: { success: true, data: [] } });
    expect(await fetchCountries()).toEqual([]);
  });
});

describe('fetchChildren', () => {
  it('asks for the root level with an empty parentId and the country, up to 1000', async () => {
    axios.get.mockResolvedValue({ data: { data: [{ id: 1 }] } });
    await fetchChildren({ countryCode: 'BD' });
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/v1/locations', {
      params: { countryCode: 'BD', parentId: '', limit: 1000 },
    });
  });

  it('asks for the children of a parent', async () => {
    axios.get.mockResolvedValue({ data: { data: [{ id: 10 }] } });
    expect(await fetchChildren({ countryCode: 'BD', parentId: 1 })).toEqual([{ id: 10 }]);
    expect(axios.get.mock.calls[0][1].params).toEqual({ countryCode: 'BD', parentId: 1, limit: 1000 });
  });

  it('collects every page when the server has more than one', async () => {
    axios.get
      .mockResolvedValueOnce({ data: { data: [{ id: 1 }], meta: { page: 1, totalPages: 2 } } })
      .mockResolvedValueOnce({ data: { data: [{ id: 2 }], meta: { page: 2, totalPages: 2 } } });
    expect(await fetchChildren({ countryCode: 'BD', parentId: 5 })).toEqual([{ id: 1 }, { id: 2 }]);
    expect(axios.get.mock.calls[1][1].params.page).toBe(2);
  });

  it('lets the caller see a failure instead of hiding it as an empty list', async () => {
    axios.get.mockRejectedValue(new Error('network'));
    await expect(fetchChildren({ countryCode: 'BD' })).rejects.toThrow('network');
  });
});

describe('sortByName', () => {
  it('orders by English name, keeps the originals untouched', () => {
    const rows = [{ name_en: 'Sylhet' }, { name_en: 'Barishal' }, { name_en: 'Dhaka' }];
    expect(sortByName(rows).map((r) => r.name_en)).toEqual(['Barishal', 'Dhaka', 'Sylhet']);
    expect(rows[0].name_en).toBe('Sylhet');
  });
});

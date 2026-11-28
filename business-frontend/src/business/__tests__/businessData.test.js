import axios from 'axios';
import {
  getStoredBusinessId,
  displayBusinessName,
  displayBusinessType,
  pickActiveBusiness,
  persistActiveBusiness,
  buildBusinessHeader,
} from '../businessData';
import { businessApi, catalogApi } from '../../services/ErpApiService';
import { attachBusinessHeaderIfErp } from '../../utils/api';

jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
  delete: jest.fn(),
  interceptors: {
    request: { use: jest.fn() },
    response: { use: jest.fn() },
  },
}));

const makeStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
};

describe('businessData pure helpers', () => {
  test('getStoredBusinessId trims and returns null when blank or missing', () => {
    expect(getStoredBusinessId(makeStorage())).toBeNull();
    expect(getStoredBusinessId(makeStorage({ business_uuid: '   ' }))).toBeNull();
    expect(getStoredBusinessId(makeStorage({ business_uuid: ' biz-1 ' }))).toBe('biz-1');
  });

  test('displayBusinessName prefers Bangla by default and English when lang=en', () => {
    const biz = { business_name: 'রহিম ফার্মেসি', business_name_en: 'Rahim Pharmacy' };
    expect(displayBusinessName(biz, 'bn')).toBe('রহিম ফার্মেসি');
    expect(displayBusinessName(biz, 'en')).toBe('Rahim Pharmacy');
    expect(displayBusinessName({ business_name_en: 'Only EN' }, 'bn')).toBe('Only EN');
    expect(displayBusinessName({ business_name: 'শুধু বাংলা' }, 'en')).toBe('শুধু বাংলা');
    expect(displayBusinessName(null, 'bn')).toBe('');
  });

  test('displayBusinessType prefers Bangla by default and English when lang=en', () => {
    const biz = { business_type_name: 'Pharmacy', business_type_name_bn: 'ফার্মেসি' };
    expect(displayBusinessType(biz, 'bn')).toBe('ফার্মেসি');
    expect(displayBusinessType(biz, 'en')).toBe('Pharmacy');
    expect(displayBusinessType({}, 'bn')).toBe('');
  });

  test('pickActiveBusiness prefers valid stored id, else primary active, else first active', () => {
    const list = [
      { business_uuid: 'b1', business_name: 'Shop 1', is_primary: false, is_active: true },
      { business_uuid: 'b2', business_name: 'Shop 2', is_primary: true, is_active: true },
      { business_uuid: 'b3', business_name: 'Shop 3', is_primary: false, is_active: false },
    ];
    expect(pickActiveBusiness(list, 'b1').business_uuid).toBe('b1');
    expect(pickActiveBusiness(list, 'unknown').business_uuid).toBe('b2');
    expect(pickActiveBusiness(list, 'b3').business_uuid).toBe('b2'); // inactive ignored
    expect(pickActiveBusiness(list, null).business_uuid).toBe('b2');
    expect(pickActiveBusiness([], 'b1')).toBeNull();
  });

  test('persistActiveBusiness stores business_uuid, hasBusiness, and business_type_uuid', () => {
    const storage = makeStorage();
    persistActiveBusiness(
      { business_uuid: 'b2', business_type_uuid: 'bt-9' },
      storage,
    );
    expect(storage.getItem('business_uuid')).toBe('b2');
    expect(storage.getItem('business_type_uuid')).toBe('bt-9');
    expect(storage.getItem('hasBusiness')).toBe('true');

    persistActiveBusiness({ business_uuid: 'b3' }, storage);
    expect(storage.getItem('business_uuid')).toBe('b3');
    expect(storage.getItem('business_type_uuid')).toBeNull();
  });

  test('buildBusinessHeader returns X-Business-Id only when a business_uuid is stored', () => {
    expect(buildBusinessHeader(makeStorage())).toEqual({});
    expect(buildBusinessHeader(makeStorage({ business_uuid: 'b-42' }))).toEqual({
      'X-Business-Id': 'b-42',
    });
  });
});

describe('ErpApiService and axios X-Business-Id wiring', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('accessToken', 'tok-1');
    localStorage.setItem('tenant_uuid', 't-1');
  });

  test('ErpApiService sends X-Business-Id header when business_uuid is stored and omits when absent', async () => {
    axios.get.mockResolvedValue({ data: { success: true, data: [] } });

    await catalogApi.listProducts();
    expect(axios.get.mock.calls[0][1].headers['X-Business-Id']).toBeUndefined();

    localStorage.setItem('business_uuid', 'biz-99');
    await catalogApi.listProducts();
    expect(axios.get.mock.calls[1][1].headers['X-Business-Id']).toBe('biz-99');
  });

  test('businessApi.listBusinesses calls GET /businesses and extracts data array', async () => {
    const rows = [{ business_uuid: 'biz-1', business_name: 'দোকান ১', is_primary: true }];
    axios.get.mockResolvedValue({ data: { success: true, data: rows } });

    const result = await businessApi.listBusinesses();
    expect(result).toEqual(rows);
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringMatching(/\/businesses$/),
      expect.objectContaining({
        params: expect.objectContaining({ tenant_uuid: 't-1', limit: 0 }),
      }),
    );
  });

  test('attachBusinessHeaderIfErp attaches X-Business-Id for ERP API URLs only (not auth server)', () => {
    const erpBase = 'http://localhost:3040/api/v1';

    const erpCfg = attachBusinessHeaderIfErp(
      { url: `${erpBase}/finance/accounts`, headers: {} },
      'biz-7',
      erpBase,
    );
    expect(erpCfg.headers['X-Business-Id']).toBe('biz-7');

    const relCfg = attachBusinessHeaderIfErp(
      { url: '/finance/accounts', headers: {} },
      'biz-7',
      erpBase,
    );
    expect(relCfg.headers['X-Business-Id']).toBe('biz-7');

    const authCfg = attachBusinessHeaderIfErp(
      { url: 'http://localhost:5001/api/v1/locations/countries', headers: {} },
      'biz-7',
      erpBase,
    );
    expect(authCfg.headers['X-Business-Id']).toBeUndefined();

    const noBizCfg = attachBusinessHeaderIfErp(
      { url: `${erpBase}/finance/accounts`, headers: {} },
      null,
      erpBase,
    );
    expect(noBizCfg.headers['X-Business-Id']).toBeUndefined();
  });
});

jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
const MarketplaceProductModel = require('../src/models/MarketplaceProductModel');

afterEach(() => jest.restoreAllMocks());

describe('MarketplaceProductModel S11 filters & sort', () => {
  it('applies min_price, max_price, and price_asc sort in SQL', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({ rows: [{ product_uuid: 'p1', name: 'Item', selling_price: '500.00', online_price: null, live_stock: '3', attributes: {} }] })
      .mockResolvedValueOnce({ rows: [{ total: '1' }] });

    const res = await MarketplaceProductModel.getProducts({
      min_price: 200,
      max_price: 1000,
      sort: 'price_asc',
    });

    expect(res.total).toBe(1);
    const [sql, params] = spy.mock.calls[0];
    expect(sql).toMatch(/COALESCE\(p\.online_price, p\.selling_price\) >= \$/);
    expect(sql).toMatch(/COALESCE\(p\.online_price, p\.selling_price\) <= \$/);
    expect(sql).toMatch(/ORDER BY COALESCE\(p\.online_price, p\.selling_price\) ASC/);
    expect(params).toContain(200);
    expect(params).toContain(1000);
  });

  it('GET /api/v1/marketplace/products forwards min_price, max_price, and sort', async () => {
    const spy = jest.spyOn(MarketplaceProductModel, 'getProducts').mockResolvedValue({
      products: [],
      total: 0,
      page: 1,
      limit: 20,
    });

    const app = createApp();
    const res = await request(app).get('/api/v1/marketplace/products?min_price=100&max_price=500&sort=price_desc');
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({
      min_price: 100,
      max_price: 500,
      sort: 'price_desc',
    }));
  });

  it('applies location filter on business address in SQL', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ total: '0' }] });

    await MarketplaceProductModel.getProducts({ location: 'Dhaka' });
    const [sql, params] = spy.mock.calls[0];
    expect(sql).toMatch(/b\.address ILIKE \$/);
    expect(params).toContain('%Dhaka%');
  });

  it('GET /api/v1/marketplace/products forwards location query param', async () => {
    const spy = jest.spyOn(MarketplaceProductModel, 'getProducts').mockResolvedValue({
      products: [],
      total: 0,
      page: 1,
      limit: 20,
    });

    const app = createApp();
    const res = await request(app).get('/api/v1/marketplace/products?location=Rajshahi');
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ location: 'Rajshahi' }));
  });
});

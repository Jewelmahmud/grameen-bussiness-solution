jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
const marketplaceRules = require('../src/marketplace/marketplaceRules');
const MarketplaceProductModel = require('../src/models/MarketplaceProductModel');
const MarketplaceOrderModel = require('../src/models/MarketplaceOrderModel');
const { bearer, USER_A } = require('./helpers/auth');

const PROD_1 = '11111111-1111-4111-8111-111111111111';

afterEach(() => jest.restoreAllMocks());

describe('marketplaceRules S13 review helpers', () => {
  it('planReviewSubmission validates 1..5 rating and comment', () => {
    expect(() => marketplaceRules.planReviewSubmission({ rating: 0 })).toThrow(/রেটিং/);
    expect(() => marketplaceRules.planReviewSubmission({ rating: 6 })).toThrow(/রেটিং/);
    const rev = marketplaceRules.planReviewSubmission({ rating: 5, comment: 'অসাধারণ পণ্য', reviewer_name: 'Karim' });
    expect(rev).toEqual({ rating: 5, comment: 'অসাধারণ পণ্য', reviewer_name: 'Karim' });
  });

  it('summarizeReviews computes average_rating and review_count', () => {
    expect(marketplaceRules.summarizeReviews([])).toEqual({ average_rating: 0, review_count: 0 });
    expect(marketplaceRules.summarizeReviews([{ rating: 5 }, { rating: 4 }])).toEqual({ average_rating: 4.5, review_count: 2 });
  });
});

describe('Marketplace S13–S14 review & admin summary routes', () => {
  it('GET /products/:id/reviews is public; POST requires auth', async () => {
    jest.spyOn(MarketplaceProductModel, 'listReviews').mockResolvedValue({
      items: [{ user_uuid: USER_A, rating: 5, comment: 'Good' }],
      average_rating: 5,
      review_count: 1,
    });
    jest.spyOn(MarketplaceProductModel, 'addReview').mockResolvedValue({
      items: [{ user_uuid: USER_A, rating: 5, comment: 'Good' }],
      average_rating: 5,
      review_count: 1,
    });

    const app = createApp();
    const pubRes = await request(app).get(`/api/v1/marketplace/products/${PROD_1}/reviews`);
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.review_count).toBe(1);

    const unauth = await request(app).post(`/api/v1/marketplace/products/${PROD_1}/reviews`).send({ rating: 5 });
    expect(unauth.status).toBe(401);

    const authRes = await request(app)
      .post(`/api/v1/marketplace/products/${PROD_1}/reviews`)
      .set(bearer(USER_A, 'customer'))
      .send({ rating: 5, comment: 'Good' });
    expect(authRes.status).toBe(201);
    expect(authRes.body.data.average_rating).toBe(5);
  });

  it('GET /admin/marketplace/summary & /disputes require admin role', async () => {
    const app = createApp();
    const unauth = await request(app).get('/api/v1/admin/marketplace/summary');
    expect(unauth.status).toBe(401);

    jest.spyOn(MarketplaceOrderModel, 'getAdminSummary').mockResolvedValue({
      total_orders: 10,
      gross_sales: 50000,
      total_commission: 2500,
      open_returns: 1,
    });
    jest.spyOn(MarketplaceOrderModel, 'listDisputes').mockResolvedValue({
      items: [{ order_number: 'GB-202611-0001', return_status: 'requested' }],
      total: 1,
    });

    const adminAuth = bearer(USER_A, 'admin');
    const sumRes = await request(app).get('/api/v1/admin/marketplace/summary').set(adminAuth);
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.data.total_commission).toBe(2500);

    const dispRes = await request(app).get('/api/v1/admin/marketplace/disputes').set(adminAuth);
    expect(dispRes.status).toBe(200);
    expect(dispRes.body.data.items).toHaveLength(1);
  });
});

describe('MarketplaceProductModel review hardening', () => {
  it('listReviews strips user_uuid from public review items', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValueOnce({
      rows: [{
        attributes: {
          marketplace: {
            reviews: [
              { user_uuid: USER_A, reviewer_name: 'Karim', rating: 5, comment: 'Great', created_at: '2026-12-01T00:00:00Z' },
            ],
          },
        },
      }],
    });

    const res = await MarketplaceProductModel.listReviews(PROD_1);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].user_uuid).toBeUndefined();
    expect(res.items[0]).toEqual({
      reviewer_name: 'Karim',
      rating: 5,
      comment: 'Great',
      created_at: '2026-12-01T00:00:00Z',
    });
  });

  it('addReview rejects users who have not purchased the product (403)', async () => {
    jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({ rows: [{ attributes: {} }] }) // product lookup
      .mockResolvedValueOnce({ rows: [] }); // purchase check

    await expect(
      MarketplaceProductModel.addReview(PROD_1, USER_A, { rating: 5, comment: 'Nice' }),
    ).rejects.toMatchObject({ statusCode: 403, message: /কিনতে হবে/ });
  });

  it('addReview allows verified buyers, resolves name from user_cache, and strips user_uuid from response', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({ rows: [{ attributes: {} }] }) // product lookup
      .mockResolvedValueOnce({ rows: [{ order_uuid: 'ord-1' }] }) // verified purchase check
      .mockResolvedValueOnce({ rows: [{ full_name: 'Rahim Uddin' }] }) // user_cache lookup
      .mockResolvedValueOnce({ rows: [] }); // update product attributes

    const res = await MarketplaceProductModel.addReview(PROD_1, USER_A, { rating: 4, comment: 'Solid' });
    expect(res.review_count).toBe(1);
    expect(res.average_rating).toBe(4);
    expect(res.items[0].user_uuid).toBeUndefined();
    expect(res.items[0].reviewer_name).toBe('Rahim Uddin');

    // Stored JSONB still keeps user_uuid internally for per-user deduplication
    const savedJson = JSON.parse(spy.mock.calls[3][1][1]);
    expect(savedJson.marketplace.reviews[0].user_uuid).toBe(USER_A);
    expect(savedJson.marketplace.reviews[0].reviewer_name).toBe('Rahim Uddin');
  });
});

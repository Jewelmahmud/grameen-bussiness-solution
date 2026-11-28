jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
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

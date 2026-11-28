jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
const promotionRules = require('../src/promotions/promotionRules');
const PromotionModel = require('../src/models/PromotionModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const CUST_1 = 'c1111111-1111-4111-8111-111111111111';
const PROMO_1 = 'p1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };

afterEach(() => jest.restoreAllMocks());

describe('promotionRules pure domain logic', () => {
  it('planPromotion validates code, type, percentage bounds, and uppercases code', () => {
    expect(() => promotionRules.planPromotion({ code: '  ', name: 'Eid', promo_type: 'percentage', discount_value: 10 })).toThrow();
    expect(() => promotionRules.planPromotion({ code: 'EID10', name: 'Eid', promo_type: 'bogus', discount_value: 10 })).toThrow();
    expect(() => promotionRules.planPromotion({ code: 'EID10', name: 'Eid', promo_type: 'percentage', discount_value: 120 })).toThrow();
    expect(() => promotionRules.planPromotion({ code: 'EID10', name: 'Eid', promo_type: 'fixed', discount_value: -5 })).toThrow();

    const planned = promotionRules.planPromotion({
      code: ' eid-20 ',
      name: 'ঈদ উৎসব ২০%',
      promo_type: 'percentage',
      discount_value: 20,
      min_order_amount: 500,
      max_discount_amount: 300,
      valid_from: '2026-11-01',
      valid_until: '2026-11-30',
    });
    expect(planned.code).toBe('EID-20');
    expect(planned.discount_value).toBe(20);
    expect(planned.max_discount_amount).toBe(300);
  });

  it('evaluatePromoCode handles percentage cap, fixed discount, min_order, expiry, and usage_limit', () => {
    const pctPromo = {
      code: 'EID20',
      promo_type: 'percentage',
      discount_value: 20,
      min_order_amount: 500,
      max_discount_amount: 300,
      is_active: true,
      usage_limit: 5,
      usage_count: 2,
      valid_from: '2026-11-01',
      valid_until: '2026-11-30',
    };
    const res = promotionRules.evaluatePromoCode(pctPromo, { orderTotal: 2000, today: '2026-11-26' });
    expect(res.discount_amount).toBe(300); // 20% of 2000 = 400 capped at 300

    expect(() => promotionRules.evaluatePromoCode(pctPromo, { orderTotal: 300, today: '2026-11-26' })).toThrow(/ন্যূনতম/);
    expect(() => promotionRules.evaluatePromoCode({ ...pctPromo, is_active: false }, { orderTotal: 1000, today: '2026-11-26' })).toThrow();
    expect(() => promotionRules.evaluatePromoCode({ ...pctPromo, usage_count: 5 }, { orderTotal: 1000, today: '2026-11-26' })).toThrow(/সীমা/);
    expect(() => promotionRules.evaluatePromoCode(pctPromo, { orderTotal: 1000, today: '2026-12-05' })).toThrow(/মেয়াদ/);

    const fixedRes = promotionRules.evaluatePromoCode(
      { code: 'FLAT150', promo_type: 'fixed', discount_value: 150, min_order_amount: 0, is_active: true },
      { orderTotal: 100, today: '2026-11-26' },
    );
    expect(fixedRes.discount_amount).toBe(100); // cannot exceed orderTotal
  });

  it('computeEarnedPoints & planRedemption enforce loyalty rules', () => {
    expect(promotionRules.computeEarnedPoints({ is_enabled: false, points_per_amount: 100 }, 500)).toBe(0);
    expect(promotionRules.computeEarnedPoints({ is_enabled: true, points_per_amount: 100 }, 550)).toBe(5);

    const settings = {
      is_enabled: true,
      points_per_amount: 100,
      point_value_bdt: 2,
      min_redeem_points: 20,
      max_redeem_pct: 50,
    };
    expect(() => promotionRules.planRedemption(settings, { availablePoints: 100, points: 10, orderTotal: 500 })).toThrow(/সর্বনিম্ন/);
    expect(() => promotionRules.planRedemption(settings, { availablePoints: 30, points: 50, orderTotal: 500 })).toThrow(/পর্যাপ্ত/);
    expect(() => promotionRules.planRedemption(settings, { availablePoints: 500, points: 200, orderTotal: 500 })).toThrow(/50%|৫০%/);

    const ok = promotionRules.planRedemption(settings, { availablePoints: 100, points: 50, orderTotal: 500 });
    expect(ok.points).toBe(50);
    expect(ok.discount_amount).toBe(100);
    expect(ok.balance_after).toBe(50);
  });
});

describe('PromotionModel & Routes', () => {
  it('createPromotion maps duplicate code 23505 to 409 Bangla message', async () => {
    const err = Object.assign(new Error('dup'), { code: '23505' });
    jest.spyOn(SafeQuery, 'execute').mockRejectedValue(err);
    await expect(PromotionModel.createPromotion(SCOPE_A, {
      code: 'EID20', name: 'ঈদ অফার', promo_type: 'percentage', discount_value: 20,
    }, USER_A)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('gracefully handles pre-migration 42P01 on listPromotions GET vs 503 on write', async () => {
    const missing = Object.assign(new Error('relation "sales.promotions" does not exist'), { code: '42P01' });
    jest.spyOn(SafeQuery, 'execute').mockRejectedValue(missing);
    const list = await PromotionModel.listPromotions(SCOPE_A);
    expect(list).toEqual([]);
    const settings = await PromotionModel.getLoyaltySettings(SCOPE_A);
    expect(settings.is_enabled).toBe(false);

    await expect(PromotionModel.createPromotion(SCOPE_A, {
      code: 'EID20', name: 'ঈদ অফার', promo_type: 'percentage', discount_value: 20,
    }, USER_A)).rejects.toMatchObject({ statusCode: 503 });
  });

  it('earnPoints updates sales.customers.loyalty_points and writes loyalty_transactions', async () => {
    const client = fakeClient([
      [/FROM sales\.tenant_customers tc/, [{ user_uuid: CUST_1, loyalty_points: 15, name: 'করিম', phone: '01700000001' }]],
      [/UPDATE sales\.customers SET loyalty_points/, [{ loyalty_points: 25 }]],
      [/INSERT INTO sales\.loyalty_transactions/, (p) => [{ tx_uuid: 't1', tx_type: p[4], points: p[5], balance_after: p[6] }]],
    ]);
    jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(client));
    const res = await PromotionModel.earnPoints(SCOPE_A, CUST_1, { points: 10, notes: 'POS sale' }, USER_A);
    expect(res.balance_after).toBe(25);
    expect(res.tx.points).toBe(10);
  });

  it('HTTP /promotions* enforces auth/feature gates and returns 200/201 when enabled', async () => {
    const app = createApp();
    const unauth = await request(app).get('/api/v1/promotions');
    expect(unauth.status).toBe(401);

    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'vendor_free', features: ['marketplace'], limits: {} });
    const denied = await request(app).get('/api/v1/promotions').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('PLAN_FEATURE_REQUIRED');

    PlanModel.getForTenant.mockResolvedValue({ code: 'dokandar', features: ['promotions', 'sales'], limits: {} });
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    jest.spyOn(PromotionModel, 'listPromotions').mockResolvedValue([{ promotion_uuid: PROMO_1, code: 'EID20' }]);
    jest.spyOn(PromotionModel, 'validateCode').mockResolvedValue({ code: 'EID20', discount_amount: 200, final_total: 800 });

    const listRes = await request(app).get('/api/v1/promotions').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const valRes = await request(app)
      .post('/api/v1/promotions/validate')
      .set(bearer(USER_A, 'grameen_business_tenant'))
      .send({ code: 'EID20', order_total: 1000 });
    expect(valRes.status).toBe(200);
    expect(valRes.body.data.discount_amount).toBe(200);
  });
});

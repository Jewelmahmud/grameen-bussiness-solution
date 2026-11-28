jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const marketplaceOrderRules = require('../src/marketplace/marketplaceOrderRules');
const MarketplaceOrderModel = require('../src/models/MarketplaceOrderModel');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };
const ORD_1 = 'd1111111-1111-4111-8111-111111111111';

afterEach(() => jest.restoreAllMocks());

describe('marketplaceOrderRules S12 return rules', () => {
  it('planReturnRequest allows only delivered orders with non-empty reason', () => {
    expect(() => marketplaceOrderRules.planReturnRequest('shipped', 'none', { reason: 'Damaged' })).toThrow(/ডেলিভারি/);
    expect(() => marketplaceOrderRules.planReturnRequest('delivered', 'requested', { reason: 'Damaged' })).toThrow(/ইতিমধ্যে/);
    expect(() => marketplaceOrderRules.planReturnRequest('delivered', 'none', { reason: '' })).toThrow(/কারণ/);
    expect(marketplaceOrderRules.planReturnRequest('delivered', 'none', { reason: 'পণ্য ভাঙা' })).toEqual({
      returnStatus: 'requested',
      reason: 'পণ্য ভাঙা',
    });
  });

  it('planReturnDecision validates approve and reject', () => {
    expect(() => marketplaceOrderRules.planReturnDecision('none', { action: 'approve' })).toThrow(/অনুরোধ/);
    expect(marketplaceOrderRules.planReturnDecision('requested', { action: 'approve' })).toEqual({
      returnStatus: 'approved',
      paymentStatus: 'refunded',
      decisionNote: null,
    });
    expect(() => marketplaceOrderRules.planReturnDecision('requested', { action: 'reject', reason: '' })).toThrow(/কারণ/);
    expect(marketplaceOrderRules.planReturnDecision('requested', { action: 'reject', reason: 'ব্যবহৃত পণ্য' })).toEqual({
      returnStatus: 'rejected',
      paymentStatus: null,
      decisionNote: 'ব্যবহৃত পণ্য',
    });
  });
});

describe('Marketplace S12 buyer return & seller return-decision routes', () => {
  it('POST /api/v1/marketplace/orders/:orderUuid/return requires auth and forwards buyer return', async () => {
    const app = createApp();
    const unauth = await request(app).post(`/api/v1/marketplace/orders/${ORD_1}/return`).send({ reason: 'Broken' });
    expect(unauth.status).toBe(401);

    jest.spyOn(MarketplaceOrderModel, 'requestBuyerReturn').mockResolvedValue({
      order_uuid: ORD_1,
      return_status: 'requested',
      return_reason: 'Broken',
    });

    const res = await request(app)
      .post(`/api/v1/marketplace/orders/${ORD_1}/return`)
      .set(bearer(USER_A, 'customer'))
      .send({ reason: 'Broken' });
    expect(res.status).toBe(200);
    expect(res.body.data.return_status).toBe('requested');
  });

  it('POST /api/v1/marketplace-seller/orders/:orderUuid/return-decision approves return', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'vendor_free', features: ['marketplace'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);

    jest.spyOn(MarketplaceOrderModel, 'decideSellerReturn').mockResolvedValue({
      order_uuid: ORD_1,
      return_status: 'approved',
      payment_status: 'refunded',
    });

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/marketplace-seller/orders/${ORD_1}/return-decision`)
      .set(bearer(USER_A, 'grameen_bazaar_vendor'))
      .send({ action: 'approve' });
    expect(res.status).toBe(200);
    expect(res.body.data.return_status).toBe('approved');
    expect(res.body.data.payment_status).toBe('refunded');
  });
});

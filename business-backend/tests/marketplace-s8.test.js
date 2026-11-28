jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const marketplaceRules = require('../src/marketplace/marketplaceRules');
const MarketplaceSellerModel = require('../src/models/MarketplaceSellerModel');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };
const PROD_1 = '11111111-1111-4111-8111-111111111111';
const PROD_2 = '22222222-2222-4222-8222-222222222222';

afterEach(() => jest.restoreAllMocks());

describe('marketplaceRules pure logic', () => {
  it('computeOnlineStock handles live with buffer, fixed, and unlimited modes', () => {
    expect(marketplaceRules.computeOnlineStock(10, { stock_mode: 'live', stock_buffer: 3 })).toBe(7);
    expect(marketplaceRules.computeOnlineStock(2, { stock_mode: 'live', stock_buffer: 5 })).toBe(0);
    expect(marketplaceRules.computeOnlineStock(0, { stock_mode: 'fixed', fixed_stock: 15 })).toBe(15);
    expect(marketplaceRules.computeOnlineStock(0, { stock_mode: 'unlimited' })).toBe(999999);
    expect(marketplaceRules.computeOnlineStock(8, null)).toBe(8);
  });

  it('planListingUpdate validates prices, stock modes, and status transitions', () => {
    const prod = { selling_price: '1200.00', online_price: null, attributes: {} };

    const submitted = marketplaceRules.planListingUpdate(prod, {
      action: 'submit',
      online_price: 1150,
      online_description: 'অরিজিনাল পণ্য',
      stock_mode: 'live',
      stock_buffer: 2,
    });
    expect(submitted.isMarketplaceEnabled).toBe(true);
    expect(submitted.marketplaceStatus).toBe('pending_review');
    expect(submitted.onlinePrice).toBe(1150);
    expect(submitted.mpConfig.stock_mode).toBe('live');
    expect(submitted.mpConfig.stock_buffer).toBe(2);

    const paused = marketplaceRules.planListingUpdate(prod, { action: 'pause' });
    expect(paused.isMarketplaceEnabled).toBe(true);
    expect(paused.marketplaceStatus).toBe('paused');

    const unpublished = marketplaceRules.planListingUpdate(prod, { action: 'unpublish' });
    expect(unpublished.isMarketplaceEnabled).toBe(false);
    expect(unpublished.marketplaceStatus).toBe('draft');

    expect(() => marketplaceRules.planListingUpdate(prod, { online_price: -5 })).toThrow(/মূল্য/);
    expect(() => marketplaceRules.planListingUpdate(prod, { stock_mode: 'weird' })).toThrow(/স্টক মোড/);
    expect(() => marketplaceRules.planListingUpdate(prod, { action: 'delete_all' })).toThrow(/অ্যাকশন/);
  });

  it('planModeration validates approve, reject, and suspend with reason', () => {
    expect(marketplaceRules.planModeration({ action: 'approve' })).toEqual({
      marketplaceStatus: 'approved',
      rejectionReason: null,
    });
    expect(() => marketplaceRules.planModeration({ action: 'reject', reason: '' })).toThrow(/কারণ/);
    expect(marketplaceRules.planModeration({ action: 'reject', reason: 'ছবি অস্পষ্ট' })).toEqual({
      marketplaceStatus: 'rejected',
      rejectionReason: 'ছবি অস্পষ্ট',
    });
    expect(marketplaceRules.planModeration({ action: 'suspend', reason: 'নীতিমালা ভঙ্গ' })).toEqual({
      marketplaceStatus: 'suspended',
      rejectionReason: 'নীতিমালা ভঙ্গ',
    });
  });
});

describe('MarketplaceSellerModel', () => {
  it('getBusinessStatus and setBusinessMarketplaceEnabled scope to tenant and business', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValueOnce({
      rows: [{ business_uuid: BIZ_A, business_name: 'Test Shop', is_marketplace_enabled: true }],
    });
    const status = await MarketplaceSellerModel.getBusinessStatus(TENANT_A, BIZ_A);
    expect(status.is_marketplace_enabled).toBe(true);
    expect(SafeQuery.execute.mock.calls[0][1]).toEqual([BIZ_A, TENANT_A]);

    jest.spyOn(SafeQuery, 'execute').mockResolvedValueOnce({
      rows: [{ business_uuid: BIZ_A, business_name: 'Test Shop', is_marketplace_enabled: false }],
    });
    const updated = await MarketplaceSellerModel.setBusinessMarketplaceEnabled(TENANT_A, BIZ_A, false);
    expect(updated.is_marketplace_enabled).toBe(false);
  });

  it('listSellerProducts returns products with computed live_stock, online_stock, and effective_price', async () => {
    jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({
        rows: [{
          product_uuid: PROD_1,
          name: 'Phone X1',
          sku: 'PH-1',
          selling_price: '15000.00',
          online_price: '14500.00',
          online_description: 'Best phone',
          is_marketplace_enabled: true,
          marketplace_status: 'approved',
          live_stock: '12',
          attributes: { marketplace: { stock_mode: 'live', stock_buffer: 2 } },
          primary_image_url: null,
        }],
      })
      .mockResolvedValueOnce({ rows: [{ total: '1' }] });

    const res = await MarketplaceSellerModel.listSellerProducts(TENANT_A, BIZ_A, { status: 'approved' });
    expect(res.total).toBe(1);
    expect(res.items[0].live_stock).toBe(12);
    expect(res.items[0].online_stock).toBe(10);
    expect(res.items[0].effective_price).toBe(14500);
  });

  it('updateProductListing updates attributes.marketplace and status', async () => {
    jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({
        rows: [{
          product_uuid: PROD_1,
          selling_price: '500.00',
          online_price: null,
          online_description: null,
          is_marketplace_enabled: false,
          marketplace_status: 'draft',
          attributes: { color: 'black' },
        }],
      })
      .mockResolvedValueOnce({
        rows: [{
          product_uuid: PROD_1,
          name: 'Mouse',
          selling_price: '500.00',
          online_price: '480.00',
          online_description: 'Wireless',
          is_marketplace_enabled: true,
          marketplace_status: 'pending_review',
          attributes: {
            color: 'black',
            marketplace: { stock_mode: 'fixed', stock_buffer: 0, fixed_stock: 20, rejection_reason: null },
          },
        }],
      });

    const out = await MarketplaceSellerModel.updateProductListing(TENANT_A, BIZ_A, PROD_1, {
      action: 'submit',
      online_price: 480,
      online_description: 'Wireless',
      stock_mode: 'fixed',
      fixed_stock: 20,
    });
    expect(out.marketplace_status).toBe('pending_review');
    expect(out.online_stock).toBe(20);
    const updateParams = SafeQuery.execute.mock.calls[1][1];
    expect(updateParams[0]).toBe(PROD_1);
    expect(updateParams[1]).toBe(TENANT_A);
    expect(updateParams[2]).toBe(BIZ_A);
  });
});

describe('Marketplace S8 API routes', () => {
  function mockOwnerAuth() {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'vendor_free', features: ['marketplace'], limits: { products: 100 } });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
  }

  it('rejects unauthenticated requests to /api/v1/marketplace-seller/status', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/marketplace-seller/status');
    expect(res.status).toBe(401);
  });

  it('GET and PATCH /api/v1/marketplace-seller/status work for vendor_free owner', async () => {
    mockOwnerAuth();
    jest.spyOn(MarketplaceSellerModel, 'getBusinessStatus').mockResolvedValue({
      business_uuid: BIZ_A,
      business_name: 'Test Shop',
      is_marketplace_enabled: true,
    });
    jest.spyOn(MarketplaceSellerModel, 'setBusinessMarketplaceEnabled').mockResolvedValue({
      business_uuid: BIZ_A,
      business_name: 'Test Shop',
      is_marketplace_enabled: false,
    });

    const app = createApp();
    const auth = bearer(USER_A, 'grameen_bazaar_vendor');

    const getRes = await request(app)
      .get('/api/v1/marketplace-seller/status')
      .set(auth);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.is_marketplace_enabled).toBe(true);

    const patchRes = await request(app)
      .patch('/api/v1/marketplace-seller/status')
      .set(auth)
      .send({ is_marketplace_enabled: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.is_marketplace_enabled).toBe(false);
  });

  it('PATCH /api/v1/marketplace-seller/products/:productUuid & POST /bulk', async () => {
    mockOwnerAuth();
    jest.spyOn(MarketplaceSellerModel, 'updateProductListing').mockResolvedValue({
      product_uuid: PROD_1,
      marketplace_status: 'pending_review',
      is_marketplace_enabled: true,
    });
    jest.spyOn(MarketplaceSellerModel, 'bulkUpdateListings').mockResolvedValue({
      updatedCount: 2,
      action: 'submit',
    });

    const app = createApp();
    const auth = bearer(USER_A, 'grameen_business_tenant');

    const singleRes = await request(app)
      .patch(`/api/v1/marketplace-seller/products/${PROD_1}`)
      .set(auth)
      .send({ action: 'submit', online_price: 950, stock_mode: 'live', stock_buffer: 1 });
    expect(singleRes.status).toBe(200);
    expect(singleRes.body.data.marketplace_status).toBe('pending_review');

    const bulkRes = await request(app)
      .post('/api/v1/marketplace-seller/products/bulk')
      .set(auth)
      .send({ product_uuids: [PROD_1, PROD_2], action: 'submit' });
    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.data.updatedCount).toBe(2);
  });

  it('admin moderation routes require admin role and moderate listings', async () => {
    const app = createApp();
    const vendorRes = await request(app)
      .get('/api/v1/admin/marketplace/listings')
      .set(bearer(USER_A, 'grameen_bazaar_vendor'));
    expect(vendorRes.status).toBe(403);

    jest.spyOn(MarketplaceSellerModel, 'listModerationQueue').mockResolvedValue({
      items: [{ product_uuid: PROD_1, marketplace_status: 'pending_review' }],
      total: 1,
      page: 1,
      limit: 20,
    });
    jest.spyOn(MarketplaceSellerModel, 'moderateProduct').mockResolvedValue({
      product_uuid: PROD_1,
      marketplace_status: 'approved',
    });

    const adminAuth = bearer(USER_A, 'admin');
    const listRes = await request(app)
      .get('/api/v1/admin/marketplace/listings?status=pending_review')
      .set(adminAuth);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.items).toHaveLength(1);

    const modRes = await request(app)
      .post(`/api/v1/admin/marketplace/listings/${PROD_1}/moderate`)
      .set(adminAuth)
      .send({ action: 'approve' });
    expect(modRes.status).toBe(200);
    expect(modRes.body.data.marketplace_status).toBe('approved');
  });
});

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

afterEach(() => jest.restoreAllMocks());

describe('marketplaceRules KYC pure logic', () => {
  it('planKycSubmission validates NID, mobile payout account, bank name, and schedule', () => {
    const validBkash = marketplaceRules.planKycSubmission({
      nid_number: '1990123456789',
      trade_license: 'TL-2026-001',
      tin_number: '123456789012',
      payout_method: 'bkash',
      payout_account: '01711000001',
      payout_account_name: 'Md. Rahim',
      payout_schedule: 'biweekly',
    });
    expect(validBkash.nidNumber).toBe('1990123456789');
    expect(validBkash.payoutMethod).toBe('bkash');
    expect(validBkash.payoutSchedule).toBe('biweekly');

    expect(() => marketplaceRules.planKycSubmission({
      nid_number: '123',
      payout_method: 'bkash',
      payout_account: '01711000001',
    })).toThrow(/NID/);

    expect(() => marketplaceRules.planKycSubmission({
      nid_number: '1234567890',
      payout_method: 'nagad',
      payout_account: '12345',
    })).toThrow(/মোবাইল/);

    expect(() => marketplaceRules.planKycSubmission({
      nid_number: '1234567890',
      payout_method: 'bank',
      payout_account: '12345678',
      payout_bank_name: '',
    })).toThrow(/ব্যাংকের নাম/);
  });

  it('planKycReview validates verify, reject, and suspend', () => {
    expect(marketplaceRules.planKycReview({ action: 'verify' })).toEqual({
      verificationStatus: 'verified',
      rejectionReason: null,
    });
    expect(() => marketplaceRules.planKycReview({ action: 'reject', reason: '' })).toThrow(/কারণ/);
    expect(marketplaceRules.planKycReview({ action: 'reject', reason: 'অস্পষ্ট NID' })).toEqual({
      verificationStatus: 'new',
      rejectionReason: 'অস্পষ্ট NID',
    });
    expect(marketplaceRules.planKycReview({ action: 'suspend', reason: 'ভুয়া তথ্য' })).toEqual({
      verificationStatus: 'suspended',
      rejectionReason: 'ভুয়া তথ্য',
    });
  });
});

describe('MarketplaceSellerModel KYC', () => {
  it('getVendorKyc returns default new state when no KYC row exists', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValueOnce({
      rows: [{
        business_uuid: BIZ_A,
        business_name: 'Test Shop',
        trade_license: 'TL-100',
        tin_number: null,
        nid_number: null,
        payout_method: null,
        payout_account: null,
        payout_schedule: null,
        verification_status: null,
      }],
    });
    const kyc = await MarketplaceSellerModel.getVendorKyc(TENANT_A, BIZ_A);
    expect(kyc.verification_status).toBe('new');
    expect(kyc.trade_license).toBe('TL-100');
  });

  it('submitVendorKyc upserts KYC and sets status to pending_verification', async () => {
    jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({
        rows: [{
          kyc_uuid: 'k1111111-1111-4111-8111-111111111111',
          business_uuid: BIZ_A,
          nid_number: '1234567890',
          trade_license: 'TL-200',
          tin_number: null,
          payout_method: 'bkash',
          payout_account: '01711000001',
          payout_schedule: 'weekly',
          verification_status: 'pending_verification',
        }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const out = await MarketplaceSellerModel.submitVendorKyc(TENANT_A, BIZ_A, {
      nid_number: '1234567890',
      trade_license: 'TL-200',
      payout_method: 'bkash',
      payout_account: '01711000001',
      payout_schedule: 'weekly',
    });
    expect(out.verification_status).toBe('pending_verification');
    expect(SafeQuery.execute).toHaveBeenCalledTimes(2);
  });
});

describe('Marketplace S9 KYC API routes', () => {
  function mockOwnerAuth() {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'vendor_free', features: ['marketplace'], limits: { products: 100 } });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
  }

  it('GET and PUT /api/v1/marketplace-seller/kyc work for vendor owner', async () => {
    mockOwnerAuth();
    jest.spyOn(MarketplaceSellerModel, 'getVendorKyc').mockResolvedValue({
      business_uuid: BIZ_A,
      verification_status: 'new',
    });
    jest.spyOn(MarketplaceSellerModel, 'submitVendorKyc').mockResolvedValue({
      business_uuid: BIZ_A,
      verification_status: 'pending_verification',
      payout_method: 'bkash',
    });

    const app = createApp();
    const auth = bearer(USER_A, 'grameen_bazaar_vendor');

    const getRes = await request(app).get('/api/v1/marketplace-seller/kyc').set(auth);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.verification_status).toBe('new');

    const putRes = await request(app)
      .put('/api/v1/marketplace-seller/kyc')
      .set(auth)
      .send({
        nid_number: '1234567890',
        payout_method: 'bkash',
        payout_account: '01711000001',
        payout_schedule: 'weekly',
      });
    expect(putRes.status).toBe(200);
    expect(putRes.body.data.verification_status).toBe('pending_verification');
  });

  it('admin KYC queue and review endpoints require admin role', async () => {
    const app = createApp();
    const vendorRes = await request(app)
      .get('/api/v1/admin/marketplace/kyc')
      .set(bearer(USER_A, 'grameen_bazaar_vendor'));
    expect(vendorRes.status).toBe(403);

    jest.spyOn(MarketplaceSellerModel, 'listKycQueue').mockResolvedValue({
      items: [{ business_uuid: BIZ_A, verification_status: 'pending_verification' }],
      total: 1,
      page: 1,
      limit: 20,
    });
    jest.spyOn(MarketplaceSellerModel, 'reviewVendorKyc').mockResolvedValue({
      business_uuid: BIZ_A,
      verification_status: 'verified',
    });

    const adminAuth = bearer(USER_A, 'admin');
    const qRes = await request(app).get('/api/v1/admin/marketplace/kyc').set(adminAuth);
    expect(qRes.status).toBe(200);
    expect(qRes.body.data.items).toHaveLength(1);

    const revRes = await request(app)
      .post(`/api/v1/admin/marketplace/kyc/${BIZ_A}/review`)
      .set(adminAuth)
      .send({ action: 'verify' });
    expect(revRes.status).toBe(200);
    expect(revRes.body.data.verification_status).toBe('verified');
  });
});

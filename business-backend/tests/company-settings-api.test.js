jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessesModel = require('../src/models/BusinessesModel');
const { bearer, TENANT_A, USER_A, USER_B } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const BIZ_B = 'b2222222-2222-4222-8222-222222222222';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };

describe('Phase 5 Item 10: Company Settings & /tenant/settings 400 fix', () => {
  const app = createApp();

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('GET /api/v1/tenant/settings', () => {
    it('derives tenant from authenticated owner without ?tenantUuid= and returns saved settings', async () => {
      jest.spyOn(TenantContext, 'resolve').mockResolvedValue({
        tenantUuid: TENANT_A,
        owner: true,
        admin: false,
        member: null,
      });
      jest.spyOn(TenantSettingsModel, 'getByTenantUuid').mockResolvedValue({
        tenant_uuid: TENANT_A,
        currency_code: 'BDT',
        currency_symbol: '৳',
        timezone: 'Asia/Dhaka',
        date_format: 'DD/MM/YYYY',
        financial_year_start: '01-07',
        enable_vat: true,
        vat_percentage: '15.00',
        enable_discount: true,
        enable_barcode: true,
        enable_warranty: true,
        low_stock_threshold: 10,
        receipt_header: 'ধন্যবাদ',
        receipt_footer: 'আবার আসবেন',
      });

      const res = await request(app)
        .get('/api/v1/tenant/settings')
        .set(bearer(USER_A, 'grameen_business_tenant'));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tenant_uuid).toBe(TENANT_A);
      expect(res.body.data.receipt_header).toBe('ধন্যবাদ');
    });

    it('returns 200 with DEFAULT_SETTINGS (is_default: true) when tenant has no saved row yet', async () => {
      jest.spyOn(TenantContext, 'resolve').mockResolvedValue({
        tenantUuid: TENANT_A,
        owner: true,
        admin: false,
        member: null,
      });
      jest.spyOn(TenantSettingsModel, 'getByTenantUuid').mockResolvedValue(null);

      const res = await request(app)
        .get('/api/v1/tenant/settings')
        .set(bearer(USER_A, 'grameen_business_tenant'));

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        tenant_uuid: TENANT_A,
        currency_code: 'BDT',
        currency_symbol: '৳',
        timezone: 'Asia/Dhaka',
        financial_year_start: '01-07',
        is_default: true,
      });
    });

    it('returns 403 when non-admin passes another tenantUuid in query', async () => {
      jest.spyOn(TenantContext, 'resolve').mockResolvedValue({
        tenantUuid: TENANT_A,
        owner: true,
        admin: false,
        member: null,
      });

      const res = await request(app)
        .get(`/api/v1/tenant/settings?tenantUuid=${USER_B}`)
        .set(bearer(USER_A, 'grameen_business_tenant'));

      expect(res.status).toBe(403);
    });

    it('returns 404 (not 401/403) when owner user has no tenant yet', async () => {
      const notFound = Object.assign(new Error('No tenant'), { statusCode: 404 });
      jest.spyOn(TenantContext, 'resolve').mockRejectedValue(notFound);

      const res = await request(app)
        .get('/api/v1/tenant/settings')
        .set(bearer(USER_A, 'grameen_business_tenant'));

      expect(res.status).toBe(404);
    });
  });

  describe('PUT & PATCH /api/v1/tenant/settings', () => {
    it('derives tenant from owner when body omits tenantUuid and saves partial updates', async () => {
      jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
      const upsertSpy = jest.spyOn(TenantSettingsModel, 'upsertForTenant').mockResolvedValue({
        tenant_uuid: TENANT_A,
        vat_percentage: 7.5,
        financial_year_start: '01-01',
      });

      const res = await request(app)
        .patch('/api/v1/tenant/settings')
        .set(bearer(USER_A, 'grameen_business_tenant'))
        .send({ vat_percentage: 7.5, financial_year_start: '01-01' });

      expect(res.status).toBe(200);
      expect(upsertSpy).toHaveBeenCalledWith(TENANT_A, expect.objectContaining({
        vat_percentage: 7.5,
        financial_year_start: '01-01',
      }));
    });

    it('rejects invalid VAT percentage, threshold, or financial_year_start with 400', async () => {
      jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);

      const badVat = await request(app)
        .patch('/api/v1/tenant/settings')
        .set(bearer(USER_A, 'grameen_business_tenant'))
        .send({ vat_percentage: 150 });
      expect(badVat.status).toBe(400);

      const badFy = await request(app)
        .put('/api/v1/tenant/settings')
        .set(bearer(USER_A, 'grameen_business_tenant'))
        .send({ financial_year_start: '99-99' });
      expect(badFy.status).toBe(400);
    });

    it('refuses staff (saas_user) on write', async () => {
      const res = await request(app)
        .patch('/api/v1/tenant/settings')
        .set(bearer(USER_A, 'saas_user'))
        .send({ enable_vat: false });
      expect(res.status).toBe(403);
    });
  });

  describe('GET & PUT /api/v1/business/profile', () => {
    it('loads active business profile scoped by X-Business-Id', async () => {
      jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
      const getSpy = jest.spyOn(BusinessesModel, 'getProfile').mockResolvedValue({
        business_uuid: BIZ_A,
        tenant_uuid: TENANT_A,
        business_name: 'রহিম স্টোর',
        business_name_en: 'Rahim Store',
        tin_number: '123456789012',
        trade_license: 'TL-9988',
        opening_time: '09:00:00',
        closing_time: '22:00:00',
      });

      const res = await request(app)
        .get('/api/v1/business/profile')
        .set(bearer(USER_A, 'grameen_business_tenant'))
        .set('X-Business-Id', BIZ_A);

      expect(res.status).toBe(200);
      expect(getSpy).toHaveBeenCalledWith(SCOPE_A);
      expect(res.body.data.tin_number).toBe('123456789012');
    });

    it('updates active business profile for owner and refuses staff (saas_user)', async () => {
      jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue({ tenantUuid: TENANT_A, businessUuid: BIZ_B });
      const updSpy = jest.spyOn(BusinessesModel, 'updateProfile').mockResolvedValue({
        business_uuid: BIZ_B,
        business_name: 'করিম ফার্মেসি',
        tin_number: '998877665544',
      });

      const forbidden = await request(app)
        .put('/api/v1/business/profile')
        .set(bearer(USER_A, 'saas_user'))
        .send({ business_name: 'x' });
      expect(forbidden.status).toBe(403);

      const ok = await request(app)
        .put('/api/v1/business/profile')
        .set(bearer(USER_A, 'grameen_business_tenant'))
        .set('X-Business-Id', BIZ_B)
        .send({
          business_name: 'করিম ফার্মেসি',
          tin_number: '998877665544',
          opening_time: '09:00',
          closing_time: '21:30',
        });

      expect(ok.status).toBe(200);
      expect(updSpy).toHaveBeenCalledWith(
        { tenantUuid: TENANT_A, businessUuid: BIZ_B },
        expect.objectContaining({ business_name: 'করিম ফার্মেসি', tin_number: '998877665544' }),
      );
    });
  });
});

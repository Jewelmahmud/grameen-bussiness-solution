jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const AuthMiddleware = require('../src/middleware/authMiddleware');
const Onboarding = require('../src/onboarding/onboardingService');
const { bearer, USER_A } = require('./helpers/auth');

const URL = '/api/v1/onboarding/business';
const COMPANY = '11111111-2222-4333-8444-0000000000cc';
const BODY = {
  business_type_uuid: '11111111-2222-4333-8444-000000000003',
  business_name: 'শপ', business_name_en: 'Shop', phone: '01712345678', requested_plan_code: 'dokandar',
};
const RESULT = { created: true, tenant_uuid: 't', business_uuid: 'b', business_type_uuid: 'bt', warehouse_uuid: 'w', plan_code: 'vendor_free' };

const OLD_ENV = process.env.GRAMEEN_BAZAAR_ID;
beforeEach(() => { AuthMiddleware.clearCaches(); process.env.GRAMEEN_BAZAAR_ID = COMPANY; });
afterEach(() => { jest.restoreAllMocks(); process.env.GRAMEEN_BAZAAR_ID = OLD_ENV; });

describe('POST /api/v1/onboarding/business', () => {
  it('needs a token', async () => {
    expect((await request(createApp()).post(URL).send(BODY)).status).toBe(401);
  });

  it('is for vendors / business tenants only', async () => {
    const spy = jest.spyOn(Onboarding, 'setupBusiness');
    const res = await request(createApp()).post(URL).set(bearer(USER_A, 'customer')).send(BODY);
    expect(res.status).toBe(403);
    expect(spy).not.toHaveBeenCalled();
  });

  it('creates for the signed-in vendor in the Grameen Bazaar company → 201', async () => {
    const spy = jest.spyOn(Onboarding, 'setupBusiness').mockResolvedValue(RESULT);
    const res = await request(createApp()).post(URL).set(bearer(USER_A, 'grameen_bazaar_vendor')).send(BODY);
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual(RESULT);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({
      userId: USER_A, companyId: COMPANY, input: expect.objectContaining({ business_name_en: 'Shop' }),
    }));
  });

  it('answers 200 when everything already existed', async () => {
    jest.spyOn(Onboarding, 'setupBusiness').mockResolvedValue({ ...RESULT, created: false });
    const res = await request(createApp()).post(URL).set(bearer(USER_A, 'grameen_business_tenant')).send(BODY);
    expect(res.status).toBe(200);
  });

  it('passes 4xx messages through', async () => {
    jest.spyOn(Onboarding, 'setupBusiness').mockRejectedValue(Object.assign(new Error('Unknown plan'), { statusCode: 400 }));
    const res = await request(createApp()).post(URL).set(bearer(USER_A, 'grameen_bazaar_vendor')).send(BODY);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Unknown plan');
  });

  it('hides database errors', async () => {
    jest.spyOn(Onboarding, 'setupBusiness').mockRejectedValue(new Error('relation "x" does not exist'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(createApp()).post(URL).set(bearer(USER_A, 'grameen_bazaar_vendor')).send(BODY);
    expect(res.status).toBe(500);
    expect(res.body.message).not.toMatch(/relation/);
  });
});

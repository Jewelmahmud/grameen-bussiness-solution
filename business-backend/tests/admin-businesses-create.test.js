/**
 * POST /api/v1/admin/businesses: the business setup page sends the English name as
 * business_name_en (no `name`); that must pass validation and reach the model.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const AuthMiddleware = require('../src/middleware/authMiddleware');
const BusinessesModel = require('../src/models/BusinessesModel');
const { bearer, USER_A } = require('./helpers/auth');

const TENANT = '11111111-2222-4333-8444-555555555555';
const TYPE = '11111111-2222-4333-8444-666666666666';

beforeEach(() => AuthMiddleware.clearCaches());
afterEach(() => jest.restoreAllMocks());

describe('POST /api/v1/admin/businesses', () => {
  it('accepts business_name_en without name', async () => {
    const create = jest.spyOn(BusinessesModel, 'create').mockResolvedValue({ business_uuid: 'b1' });
    const res = await request(createApp())
      .post('/api/v1/admin/businesses')
      .set(bearer(USER_A, 'super_admin'))
      .send({ tenant_uuid: TENANT, business_type_uuid: TYPE, business_name: 'টেস্ট শপ', business_name_en: 'Test Shop' });
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ business_name_en: 'Test Shop' }));
  });

  it('still accepts the older `name` field', async () => {
    jest.spyOn(BusinessesModel, 'create').mockResolvedValue({ business_uuid: 'b1' });
    const res = await request(createApp())
      .post('/api/v1/admin/businesses')
      .set(bearer(USER_A, 'super_admin'))
      .send({ tenant_uuid: TENANT, business_type_uuid: TYPE, business_name: 'শপ', name: 'Shop' });
    expect(res.status).toBe(201);
  });
});

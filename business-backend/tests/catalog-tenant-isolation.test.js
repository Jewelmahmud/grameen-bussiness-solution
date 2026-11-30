jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const ProductModel = require('../src/models/ProductModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const CatalogOwnership = require('../src/utils/catalogOwnership');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const {
  TENANT_A, TENANT_B, USER_A, ADMIN_ID, bearer,
} = require('./helpers/auth');

const BUSINESS = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ITEM_OF_B = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ITEM_OF_A = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
let app;
let AUTH;

/** Database boundary: which tenant owns each user and each catalog row. */
function givenDatabase() {
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockImplementation(async (id) =>
    (id === USER_A ? TENANT_A : null));
  jest.spyOn(CatalogOwnership, 'ownerTenant').mockImplementation(async (resource, id) => {
    if (id === ITEM_OF_A) return TENANT_A;
    if (id === ITEM_OF_B) return TENANT_B;
    return null;
  });
  for (const fn of ['getProductByUuid', 'createProduct', 'updateProduct', 'deleteProduct',
    'getBrands', 'updateBrand', 'deleteBrand', 'getCategories', 'updateCategory',
    'deleteCategory', 'updateUnit', 'deleteUnit']) {
    jest.spyOn(ProductModel, fn).mockResolvedValue({ ok: true });
  }
  jest.spyOn(ProductModel, 'getProducts').mockResolvedValue([]);
// Plan limits are covered in plans-api.test.js.
  jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  jest.spyOn(PlanModel, 'countTenantProducts').mockResolvedValue(0);
}

beforeEach(() => {
  app = createApp();
  givenDatabase();
  jest.spyOn(require('../src/models/MemberModel'), 'findActiveByUser').mockResolvedValue(null); // shoppers have no staff membership
});
afterEach(() => jest.restoreAllMocks());

describe('catalog requires authentication', () => {
  it.each([
    ['get', `/api/v1/catalog/products?tenant_uuid=${TENANT_B}`],
    ['post', '/api/v1/catalog/products'],
    ['put', `/api/v1/catalog/products/${ITEM_OF_B}`],
    ['delete', `/api/v1/catalog/products/${ITEM_OF_B}`],
    ['get', `/api/v1/catalog/brands?tenant_uuid=${TENANT_B}`],
  ])('%s %s without a token is 401 and touches no data', async (method, url) => {
    const res = await request(app)[method](url).send({ tenant_uuid: TENANT_B });
    expect(res.status).toBe(401);
    expect(ProductModel.getProducts).not.toHaveBeenCalled();
    expect(ProductModel.createProduct).not.toHaveBeenCalled();
    expect(ProductModel.updateProduct).not.toHaveBeenCalled();
    expect(ProductModel.deleteProduct).not.toHaveBeenCalled();
    expect(ProductModel.getBrands).not.toHaveBeenCalled();
  });
});

describe('a tenant only sees and changes its own catalog', () => {
  beforeEach(() => { AUTH = bearer(USER_A, 'grameen_business_tenant'); });

  it("listing products with another tenant_uuid returns the caller's own tenant", async () => {
    const res = await request(app).get(`/api/v1/catalog/products?tenant_uuid=${TENANT_B}`).set(AUTH);
    expect(res.status).toBe(200);
    expect(ProductModel.getProducts).toHaveBeenCalledWith(expect.objectContaining({ tenantUuid: TENANT_A }));
  });

  it("listing products without tenant_uuid uses the caller's tenant", async () => {
    const res = await request(app).get('/api/v1/catalog/products').set(AUTH);
    expect(res.status).toBe(200);
    expect(ProductModel.getProducts).toHaveBeenCalledWith(expect.objectContaining({ tenantUuid: TENANT_A }));
  });

  it("creating a product for another tenant creates it in the caller's tenant", async () => {
    const res = await request(app).post('/api/v1/catalog/products').set(AUTH).send({
      tenant_uuid: TENANT_B, business_uuid: BUSINESS, name: 'Rice', sku: 'R-1', selling_price: 60,
    });
    expect(res.status).toBe(201);
    expect(ProductModel.createProduct).toHaveBeenCalledWith(expect.objectContaining({ tenant_uuid: TENANT_A }));
  });

  it.each([
    ['get', 'products', 'getProductByUuid'],
    ['put', 'products', 'updateProduct'],
    ['delete', 'products', 'deleteProduct'],
    ['put', 'brands', 'updateBrand'],
    ['delete', 'brands', 'deleteBrand'],
    ['put', 'categories', 'updateCategory'],
    ['delete', 'categories', 'deleteCategory'],
    ['put', 'units', 'updateUnit'],
    ['delete', 'units', 'deleteUnit'],
  ])("%s on another tenant's %s is 404 and the model is not called", async (method, resource, modelFn) => {
    const res = await request(app)[method](`/api/v1/catalog/${resource}/${ITEM_OF_B}`).set(AUTH).send({ name: 'x' });
    expect(res.status).toBe(404);
    expect(ProductModel[modelFn]).not.toHaveBeenCalled();
  });

  it.each([
    ['put', 'products', 'updateProduct'],
    ['delete', 'brands', 'deleteBrand'],
  ])('%s on its own %s reaches the model', async (method, resource, modelFn) => {
    const res = await request(app)[method](`/api/v1/catalog/${resource}/${ITEM_OF_A}`).set(AUTH).send({ name: 'x' });
    expect(res.status).toBe(200);
    expect(ProductModel[modelFn]).toHaveBeenCalled();
  });

  it('a body tenant_uuid cannot move its own product to another tenant', async () => {
    await request(app).put(`/api/v1/catalog/products/${ITEM_OF_A}`).set(AUTH).send({ tenant_uuid: TENANT_B, name: 'x' });
    expect(ProductModel.updateProduct).toHaveBeenCalledWith(ITEM_OF_A, expect.objectContaining({ tenant_uuid: TENANT_A }));
  });
});

describe('roles', () => {
  it('a free vendor (grameen_bazaar_vendor) can manage its own catalog', async () => {
    AUTH = bearer(USER_A, 'grameen_bazaar_vendor');
    const res = await request(app).get('/api/v1/catalog/products').set(AUTH);
    expect(res.status).toBe(200);
  });

  it('a shopper (customer) cannot read a tenant catalog through the ERP API', async () => {
    AUTH = bearer(USER_A, 'customer');
    const res = await request(app).get('/api/v1/catalog/products').set(AUTH);
    expect(res.status).toBe(403);
    expect(ProductModel.getProducts).not.toHaveBeenCalled();
  });

  it('a shopper cannot create products', async () => {
    AUTH = bearer(USER_A, 'customer');
    const res = await request(app).post('/api/v1/catalog/products').set(AUTH)
      .send({ business_uuid: BUSINESS, name: 'x', sku: 'x' });
    expect(res.status).toBe(403);
    expect(ProductModel.createProduct).not.toHaveBeenCalled();
  });

  it('support staff can read but not write', async () => {
    AUTH = bearer(USER_A, 'grameen_bazaar_support');
    const read = await request(app).get('/api/v1/catalog/products').set(AUTH);
    const write = await request(app).delete(`/api/v1/catalog/products/${ITEM_OF_A}`).set(AUTH);
    expect(read.status).toBe(200);
    expect(write.status).toBe(403);
  });

  it('a platform admin may choose the tenant explicitly', async () => {
    AUTH = bearer(ADMIN_ID, 'admin');
    const res = await request(app).get(`/api/v1/catalog/products?tenant_uuid=${TENANT_B}`).set(AUTH);
    expect(res.status).toBe(200);
    expect(ProductModel.getProducts).toHaveBeenCalledWith(expect.objectContaining({ tenantUuid: TENANT_B }));
  });
});

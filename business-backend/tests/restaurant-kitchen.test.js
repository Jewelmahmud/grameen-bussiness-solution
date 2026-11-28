jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const RestaurantModel = require('../src/models/RestaurantModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const {
  planTable,
  planKot,
  validateKotTransition,
  computeRecipeCost,
  planWastage,
} = require('../src/restaurant/restaurantRules');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const TBL_1 = 't1111111-1111-4111-8111-111111111111';
const KOT_1 = 'k1111111-1111-4111-8111-111111111111';
const PROD_1 = 'p1111111-1111-4111-8111-111111111111';

describe('restaurantRules (pure)', () => {
  test('planTable validates table number and capacity', () => {
    expect(planTable({ table_number: 'T-01', capacity: 6, area: 'AC' })).toMatchObject({
      tableNumber: 'T-01', capacity: 6, area: 'AC',
    });
    expect(() => planTable({ table_number: '', capacity: 4 })).toThrow();
    expect(() => planTable({ table_number: 'T-02', capacity: 0 })).toThrow();
  });

  test('planKot and validateKotTransition enforce KOT totals and workflow', () => {
    const kot = planKot({
      order_type: 'dine_in',
      items: [{ product_uuid: PROD_1, name: 'Kacchi Biryani', quantity: 2, unit_price: 350 }],
    });
    expect(kot.totalAmount).toBe(700);
    expect(() => validateKotTransition('pending', 'preparing')).not.toThrow();
    expect(() => validateKotTransition('preparing', 'ready')).not.toThrow();
    expect(() => validateKotTransition('ready', 'served')).not.toThrow();
    expect(() => validateKotTransition('served', 'cancelled')).toThrow();
  });

  test('computeRecipeCost calculates total food cost and food cost percentage', () => {
    const res = computeRecipeCost({
      yieldQty: 1,
      sellingPrice: 400,
      ingredients: [
        { ingredient_product_uuid: 'i1', name: 'Mutton', quantity: 0.25, unit: 'kg', unit_cost: 600 },
        { ingredient_product_uuid: 'i2', name: 'Rice', quantity: 0.2, unit: 'kg', unit_cost: 150 },
      ],
    });
    expect(res.totalFoodCost).toBe(180);
    expect(res.foodCostPct).toBe(45);
  });

  test('planWastage validates quantity and reason', () => {
    const w = planWastage({ product_uuid: PROD_1, quantity: 1.5, unit_cost: 200, reason: 'Spoiled' });
    expect(w.totalCost).toBe(300);
    expect(() => planWastage({ product_uuid: PROD_1, quantity: 0, reason: 'bad' })).toThrow();
  });
});

describe('Restaurant & Kitchen HTTP routes', () => {
  const app = createApp();
  const token = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue({ tenantUuid: TENANT_A, businessUuid: BIZ_A });
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'byabshayi', features: ['restaurant'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  });

  test('Tables, KOT, recipes and wastage routes work end-to-end', async () => {
    jest.spyOn(RestaurantModel, 'listTables').mockResolvedValue([{ table_uuid: TBL_1, table_number: 'T-01', status: 'available' }]);
    jest.spyOn(RestaurantModel, 'createTable').mockResolvedValue({ table_uuid: TBL_1, table_number: 'T-01' });
    jest.spyOn(RestaurantModel, 'updateTable').mockResolvedValue({ table_uuid: TBL_1, status: 'occupied' });
    jest.spyOn(RestaurantModel, 'listKots').mockResolvedValue([{ kot_uuid: KOT_1, kot_number: 'KOT-202611-0001', status: 'pending' }]);
    jest.spyOn(RestaurantModel, 'createKot').mockResolvedValue({ kot_uuid: KOT_1, kot_number: 'KOT-202611-0001' });
    jest.spyOn(RestaurantModel, 'updateKotStatus').mockResolvedValue({ kot_uuid: KOT_1, status: 'served' });
    jest.spyOn(RestaurantModel, 'listRecipes').mockResolvedValue([]);
    jest.spyOn(RestaurantModel, 'upsertRecipe').mockResolvedValue({ total_food_cost: 180, food_cost_pct: 45 });
    jest.spyOn(RestaurantModel, 'listWastage').mockResolvedValue([]);
    jest.spyOn(RestaurantModel, 'logWastage').mockResolvedValue({ wastage_uuid: 'w1', total_cost: 300 });

    expect((await request(app).get('/api/v1/restaurant/tables').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/restaurant/tables').set(token).send({ table_number: 'T-01', capacity: 4 })).status).toBe(201);
    expect((await request(app).patch(`/api/v1/restaurant/tables/${TBL_1}`).set(token).send({ status: 'occupied' })).status).toBe(200);
    expect((await request(app).get('/api/v1/restaurant/kots').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/restaurant/kots').set(token).send({ items: [{ name: 'Tea', quantity: 2, unit_price: 20 }] })).status).toBe(201);
    expect((await request(app).patch(`/api/v1/restaurant/kots/${KOT_1}/status`).set(token).send({ status: 'served' })).status).toBe(200);
    expect((await request(app).get('/api/v1/restaurant/recipes').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/restaurant/recipes').set(token).send({ menu_product_uuid: PROD_1, ingredients: [] })).status).toBe(201);
    expect((await request(app).get('/api/v1/restaurant/wastage').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/restaurant/wastage').set(token).send({ product_uuid: PROD_1, quantity: 1, reason: 'Spoiled' })).status).toBe(201);
  });
});

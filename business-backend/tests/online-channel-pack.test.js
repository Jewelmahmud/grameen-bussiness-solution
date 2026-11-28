jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const FcommerceModel = require('../src/models/FcommerceModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { planFcommerceOrder, validateFcommerceTransition } = require('../src/channel/fcommerceRules');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';

describe('fcommerceRules (pure)', () => {
  test('planFcommerceOrder computes subtotal, delivery charge and COD balance', () => {
    const order = planFcommerceOrder({
      channel: 'facebook',
      customer_name: 'Tania Akter',
      customer_phone: '01711223344',
      delivery_address: 'Dhanmondi 27, Dhaka',
      delivery_charge: 80,
      advance_paid: 200,
      items: [{ name: 'Sharee', quantity: 1, unit_price: 1500 }],
    });
    expect(order.subtotal).toBe(1500);
    expect(order.codAmount).toBe(1380);
    expect(() => validateFcommerceTransition('new', 'confirmed')).not.toThrow();
    expect(() => validateFcommerceTransition('shipped', 'delivered')).not.toThrow();
    expect(() => validateFcommerceTransition('delivered', 'cancelled')).toThrow();
  });
});

describe('Online Channel (F-commerce) HTTP routes', () => {
  const app = createApp();
  const token = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue({ tenantUuid: TENANT_A, businessUuid: BIZ_A });
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'enterprise', features: ['courier'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  });

  test('F-commerce order CRUD, status and courier dispatch routes work', async () => {
    jest.spyOn(FcommerceModel, 'listOrders').mockResolvedValue([{ order_number: 'FC-202611-0001', status: 'new' }]);
    jest.spyOn(FcommerceModel, 'createOrder').mockResolvedValue({ order_number: 'FC-202611-0001', cod_amount: 1380 });
    jest.spyOn(FcommerceModel, 'updateStatus').mockResolvedValue({ status: 'confirmed' });
    jest.spyOn(FcommerceModel, 'assignCourier').mockResolvedValue({ courier_name: 'steadfast', tracking_code: 'SF-9911', status: 'shipped' });

    expect((await request(app).get('/api/v1/online-channel/orders').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/online-channel/orders').set(token).send({
      customer_name: 'Tania', customer_phone: '01711223344', delivery_address: 'Dhaka',
      items: [{ name: 'Sharee', quantity: 1, unit_price: 1500 }],
    })).status).toBe(201);
    expect((await request(app).patch('/api/v1/online-channel/orders/o1/status').set(token).send({ status: 'confirmed' })).status).toBe(200);
    expect((await request(app).patch('/api/v1/online-channel/orders/o1/courier').set(token).send({ courier_name: 'steadfast', tracking_code: 'SF-9911' })).status).toBe(200);
  });
});

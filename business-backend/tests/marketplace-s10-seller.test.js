jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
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

describe('marketplaceOrderRules seller fulfillment & wallet', () => {
  it('planFulfillmentUpdate enforces valid transitions and maps order/payment statuses', () => {
    expect(marketplaceOrderRules.planFulfillmentUpdate('placed', 'packed')).toEqual({
      fulfillmentStatus: 'packed',
      orderStatus: 'confirmed',
      paymentStatus: null,
    });
    expect(marketplaceOrderRules.planFulfillmentUpdate('shipped', 'delivered')).toEqual({
      fulfillmentStatus: 'delivered',
      orderStatus: 'completed',
      paymentStatus: 'paid',
    });
    expect(() => marketplaceOrderRules.planFulfillmentUpdate('placed', 'delivered')).toThrow(/পরিবর্তন/);
    expect(() => marketplaceOrderRules.planFulfillmentUpdate('delivered', 'cancelled')).toThrow(/পরিবর্তন/);
  });

  it('summarizeVendorWallet computes gross, commission, net_earnings, and pending_earnings', () => {
    const summary = marketplaceOrderRules.summarizeVendorWallet([
      { subtotal: 1000, status: 'completed', notes: JSON.stringify({ fulfillment_status: 'delivered', commission_amount: 50, vendor_payout_amount: 950 }) },
      { subtotal: 2000, status: 'pending', notes: JSON.stringify({ fulfillment_status: 'placed', commission_amount: 100, vendor_payout_amount: 1900 }) },
      { subtotal: 500, status: 'cancelled', notes: JSON.stringify({ fulfillment_status: 'cancelled', commission_amount: 25, vendor_payout_amount: 475 }) },
    ]);
    expect(summary).toEqual({
      total_orders: 3,
      delivered_orders: 1,
      pending_orders: 1,
      gross_sales: 3000,
      total_commission: 150,
      net_earnings: 950,
      pending_earnings: 1900,
    });
  });
});

describe('MarketplaceOrderModel seller methods', () => {
  it('listSellerOrders returns formatted channel=grameenbazaar orders scoped to tenant and business', async () => {
    jest.spyOn(SafeQuery, 'execute')
      .mockResolvedValueOnce({
        rows: [{
          order_uuid: ORD_1,
          order_number: 'GB-202611-0001',
          order_date: '2026-11-28',
          subtotal: '1000.00',
          shipping_cost: '60.00',
          total_amount: '1060.00',
          status: 'pending',
          payment_status: 'unpaid',
          payment_method: 'cod',
          notes: JSON.stringify({
            fulfillment_status: 'placed',
            shipping_address: { name: 'Karim', phone: '01711000001', address: 'Dhaka' },
            commission_amount: 50,
            vendor_payout_amount: 950,
          }),
          item_count: '2',
        }],
      })
      .mockResolvedValueOnce({ rows: [{ total: '1' }] });

    const res = await MarketplaceOrderModel.listSellerOrders(TENANT_A, BIZ_A, {});
    expect(res.total).toBe(1);
    expect(res.items[0].fulfillment_status).toBe('placed');
    expect(res.items[0].vendor_payout_amount).toBe(950);
  });
});

describe('Marketplace Seller Orders & Wallet API routes', () => {
  function mockOwnerAuth() {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'vendor_free', features: ['marketplace'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
  }

  it('GET /orders, PATCH /orders/:orderUuid/fulfillment, and GET /wallet return 200', async () => {
    mockOwnerAuth();
    jest.spyOn(MarketplaceOrderModel, 'listSellerOrders').mockResolvedValue({
      items: [{ order_uuid: ORD_1, order_number: 'GB-202611-0001', fulfillment_status: 'placed' }],
      total: 1,
      page: 1,
      limit: 20,
    });
    jest.spyOn(MarketplaceOrderModel, 'updateSellerOrderFulfillment').mockResolvedValue({
      order_uuid: ORD_1,
      fulfillment_status: 'packed',
      status: 'confirmed',
    });
    jest.spyOn(MarketplaceOrderModel, 'getVendorWallet').mockResolvedValue({
      gross_sales: 1000,
      total_commission: 50,
      net_earnings: 950,
      pending_earnings: 0,
    });

    const app = createApp();
    const auth = bearer(USER_A, 'grameen_bazaar_vendor');

    const ordRes = await request(app).get('/api/v1/marketplace-seller/orders').set(auth);
    expect(ordRes.status).toBe(200);
    expect(ordRes.body.data.items).toHaveLength(1);

    const patchRes = await request(app)
      .patch(`/api/v1/marketplace-seller/orders/${ORD_1}/fulfillment`)
      .set(auth)
      .send({ fulfillment_status: 'packed' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.fulfillment_status).toBe('packed');

    const walletRes = await request(app).get('/api/v1/marketplace-seller/wallet').set(auth);
    expect(walletRes.status).toBe(200);
    expect(walletRes.body.data.net_earnings).toBe(950);
  });
});

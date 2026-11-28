jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const SafeQuery = require('../src/utils/safeQuery');
const StockLedger = require('../src/inventory/stockLedger');
const marketplaceOrderRules = require('../src/marketplace/marketplaceOrderRules');
const MarketplaceOrderModel = require('../src/models/MarketplaceOrderModel');
const { bearer, TENANT_A, TENANT_B, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const BIZ_B = 'b2222222-2222-4222-8222-222222222222';
const PROD_1 = '11111111-1111-4111-8111-111111111111';
const PROD_2 = '22222222-2222-4222-8222-222222222222';
const WH_A = 'a1111111-1111-4111-8111-111111111111';
const WH_B = 'a2222222-2222-4222-8222-222222222222';
const ORD_1 = 'd1111111-1111-4111-8111-111111111111';

afterEach(() => jest.restoreAllMocks());

describe('marketplaceOrderRules pure logic', () => {
  it('planCheckoutInput validates items, BD shipping phone, address, and payment method', () => {
    const valid = marketplaceOrderRules.planCheckoutInput({
      items: [{ product_uuid: PROD_1, quantity: 2 }],
      shipping_address: { name: 'Karim', phone: '01711-000001', address: 'House 12, Dhanmondi, Dhaka' },
      payment_method: 'cod',
    });
    expect(valid.items).toEqual([{ product_uuid: PROD_1, quantity: 2 }]);
    expect(valid.shippingAddress.phone).toBe('01711000001');
    expect(valid.paymentMethod).toBe('cod');

    expect(() => marketplaceOrderRules.planCheckoutInput({
      items: [],
      shipping_address: { name: 'Karim', phone: '01711000001', address: 'Dhaka' },
    })).toThrow(/কার্ট/);

    expect(() => marketplaceOrderRules.planCheckoutInput({
      items: [{ product_uuid: PROD_1, quantity: 1 }],
      shipping_address: { name: 'Karim', phone: '12345', address: 'Dhaka' },
    })).toThrow(/মোবাইল/);

    expect(() => marketplaceOrderRules.planCheckoutInput({
      items: [{ product_uuid: PROD_1, quantity: 1 }],
      shipping_address: { name: 'Karim', phone: '01711000001', address: '' },
    })).toThrow(/ঠিকানা/);
  });

  it('splitCartBySeller groups items by business_uuid and computes totals & commission', () => {
    const groups = marketplaceOrderRules.splitCartBySeller([
      { product_uuid: PROD_1, tenant_uuid: TENANT_A, business_uuid: BIZ_A, warehouse_uuid: WH_A, unit_price: 1000, quantity: 2 },
      { product_uuid: PROD_2, tenant_uuid: TENANT_B, business_uuid: BIZ_B, warehouse_uuid: WH_B, unit_price: 500, quantity: 1 },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].subtotal).toBe(2000);
    expect(groups[0].shippingCost).toBe(60);
    expect(groups[0].totalAmount).toBe(2060);
    expect(groups[0].commissionAmount).toBe(100);
    expect(groups[0].vendorPayoutAmount).toBe(1900);
    expect(groups[1].subtotal).toBe(500);
    expect(groups[1].totalAmount).toBe(560);
  });
});

describe('MarketplaceOrderModel', () => {
  it('placeCheckoutOrder splits multi-vendor cart, inserts sales.orders, and deducts stock via StockLedger', async () => {
    const mockClient = {
      query: jest.fn()
        // 1. Load products
        .mockResolvedValueOnce({
          rows: [
            {
              product_uuid: PROD_1, tenant_uuid: TENANT_A, business_uuid: BIZ_A, business_name: 'Shop A',
              name: 'Phone X1', selling_price: '1000.00', online_price: '900.00',
              is_marketplace_enabled: true, marketplace_status: 'approved', biz_mp_enabled: true, is_active: true,
              attributes: { marketplace: { stock_mode: 'live', stock_buffer: 1 } },
              live_stock: '10', warehouse_uuid: WH_A,
            },
            {
              product_uuid: PROD_2, tenant_uuid: TENANT_B, business_uuid: BIZ_B, business_name: 'Shop B',
              name: 'Charger', selling_price: '300.00', online_price: null,
              is_marketplace_enabled: true, marketplace_status: 'approved', biz_mp_enabled: true, is_active: true,
              attributes: {},
              live_stock: '5', warehouse_uuid: WH_B,
            },
          ],
        })
        // Group A: advisory lock, count, insert order, insert item
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ cnt: '0' }] })
        .mockResolvedValueOnce({ rows: [{ order_uuid: ORD_1, order_number: 'GB-202611-0001', total_amount: '1860.00', order_date: '2026-11-28', status: 'pending' }] })
        .mockResolvedValueOnce({ rows: [] })
        // Group B: advisory lock, count, insert order, insert item
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ cnt: '0' }] })
        .mockResolvedValueOnce({ rows: [{ order_uuid: 'd2222222-2222-4222-8222-222222222222', order_number: 'GB-202611-0001', total_amount: '360.00', order_date: '2026-11-28', status: 'pending' }] })
        .mockResolvedValueOnce({ rows: [] }),
    };
    jest.spyOn(SafeQuery, 'transaction').mockImplementation(async (fn) => fn(mockClient));
    jest.spyOn(StockLedger, 'applyDelta').mockResolvedValue({ delta: -2, balance: 8 });

    const out = await MarketplaceOrderModel.placeCheckoutOrder(USER_A, {
      items: [
        { product_uuid: PROD_1, quantity: 2 },
        { product_uuid: PROD_2, quantity: 1 },
      ],
      shipping_address: { name: 'Karim', phone: '01711000001', address: 'Dhaka' },
      payment_method: 'cod',
    });

    expect(out.order_count).toBe(2);
    expect(out.grand_total).toBe(2220);
    expect(StockLedger.applyDelta).toHaveBeenCalledTimes(2);
    expect(StockLedger.applyDelta).toHaveBeenCalledWith(mockClient, expect.objectContaining({
      productUuid: PROD_1,
      delta: -2,
      type: 'sale',
      referenceType: 'marketplace_order',
    }));
  });

  it('placeCheckoutOrder refuses insufficient online stock with 409', async () => {
    const mockClient = {
      query: jest.fn().mockResolvedValueOnce({
        rows: [{
          product_uuid: PROD_1, tenant_uuid: TENANT_A, business_uuid: BIZ_A, business_name: 'Shop A',
          name: 'Phone X1', selling_price: '1000.00', online_price: null,
          is_marketplace_enabled: true, marketplace_status: 'approved', biz_mp_enabled: true, is_active: true,
          attributes: { marketplace: { stock_mode: 'live', stock_buffer: 2 } },
          live_stock: '3', warehouse_uuid: WH_A,
        }],
      }),
    };
    jest.spyOn(SafeQuery, 'transaction').mockImplementation(async (fn) => fn(mockClient));

    await expect(MarketplaceOrderModel.placeCheckoutOrder(USER_A, {
      items: [{ product_uuid: PROD_1, quantity: 2 }],
      shipping_address: { name: 'Karim', phone: '01711000001', address: 'Dhaka' },
      payment_method: 'cod',
    })).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('Marketplace S10 Buyer Checkout & Orders API', () => {
  it('rejects unauthenticated checkout and order list', async () => {
    const app = createApp();
    const res1 = await request(app).post('/api/v1/marketplace/checkout').send({});
    expect(res1.status).toBe(401);
    const res2 = await request(app).get('/api/v1/marketplace/orders');
    expect(res2.status).toBe(401);
  });

  it('authenticated buyer can checkout and list orders', async () => {
    jest.spyOn(MarketplaceOrderModel, 'placeCheckoutOrder').mockResolvedValue({
      order_count: 1,
      grand_total: 960,
      orders: [{ order_uuid: ORD_1, order_number: 'GB-202611-0001', total_amount: 960 }],
    });
    jest.spyOn(MarketplaceOrderModel, 'listBuyerOrders').mockResolvedValue({
      items: [{ order_uuid: ORD_1, order_number: 'GB-202611-0001', total_amount: 960 }],
      total: 1,
      page: 1,
      limit: 20,
    });

    const app = createApp();
    const buyerAuth = bearer(USER_A, 'customer');

    const checkoutRes = await request(app)
      .post('/api/v1/marketplace/checkout')
      .set(buyerAuth)
      .send({
        items: [{ product_uuid: PROD_1, quantity: 1 }],
        shipping_address: { name: 'Karim', phone: '01711000001', address: 'Dhaka' },
        payment_method: 'cod',
      });
    expect(checkoutRes.status).toBe(201);
    expect(checkoutRes.body.data.grand_total).toBe(960);

    const listRes = await request(app)
      .get('/api/v1/marketplace/orders')
      .set(buyerAuth);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.items).toHaveLength(1);
  });
});

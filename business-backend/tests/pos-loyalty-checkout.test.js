jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const SaleModel = require('../src/models/SaleModel');
const PromotionModel = require('../src/models/PromotionModel');
const { fakeClient } = require('./helpers/fakeClient');
const { TENANT_A, USER_A } = require('./helpers/auth');

const BIZ = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
const PROD = '11111111-1111-4111-8111-111111111111';
const CUST = '99999999-9999-4999-8999-999999999999';
const WH = '22222222-2222-4222-8222-222222222222';
const ORDER_ID = '33333333-3333-4333-8333-333333333333';

afterEach(() => jest.restoreAllMocks());

function makeSaleClient({ loyaltySettings = null, loyaltyPoints = 0 } = {}) {
  return fakeClient([
    [/FROM catalog\.products/, [{ product_uuid: PROD, has_warranty: false, warranty_period: 0, warranty_type: null, requires_serial: false }]],
    [/FROM inventory\.warehouses/, [{ warehouse_uuid: WH }]],
    [/FOR UPDATE OF c/, [{ user_uuid: CUST, loyalty_points: loyaltyPoints }]],
    [/FROM sales\.tenant_customers .* FOR UPDATE/, [{}]],
    [/FROM sales\.loyalty_settings/, loyaltySettings ? [loyaltySettings] : []],
    [/^INSERT INTO sales\.orders/, (p) => [{
      order_uuid: ORDER_ID, order_number: p[2], tenant_uuid: p[0], business_uuid: p[1],
      subtotal: p[6], discount_amount: p[7], tax_amount: p[8], total_amount: p[9],
      paid_amount: p[10], due_amount: 0, status: p[11], payment_status: p[12],
      order_date: p[17], created_at: '2026-11-28T10:00:00Z', due_date: null,
    }]],
    [/^INSERT INTO sales\.order_items/, [{ id: 1 }]],
    [/^INSERT INTO sales\.loyalty_transactions/, (p) => [{
      tx_uuid: 'tx-1', tx_type: p[4], points: p[5], balance_after: p[6],
    }]],
  ]);
}

describe('Phase 7 Slice 1 follow-up: POS Loyalty Auto-Earn & Redeem', () => {
  it('auto-earns loyalty points on a completed POS sale with a customer when loyalty is enabled', async () => {
    const client = makeSaleClient({
      loyaltySettings: { is_enabled: true, points_per_amount: 100, point_value_bdt: 1, min_redeem_points: 50, max_redeem_pct: 50 },
      loyaltyPoints: 20,
    });
    jest.spyOn(pool, 'connect').mockResolvedValue(client);

    const order = await SaleModel.createOrder({
      tenantUuid: TENANT_A,
      businessUuid: BIZ,
      userId: USER_A,
      customerId: CUST,
      items: [{ productId: PROD, quantity: 1, price: 550 }],
      subtotal: 550,
      discountAmount: 0,
      totalAmount: 550,
      paymentMethod: 'cash',
    });

    expect(order.loyalty).toMatchObject({
      redeemed_points: 0,
      redeem_discount: 0,
      earned_points: 5,
      balance_after: 25,
    });
    const updates = client.find(/^UPDATE sales\.customers SET loyalty_points/);
    expect(updates).toHaveLength(1);
    expect(updates[0].params[0]).toBe(25);
    const txs = client.find(/^INSERT INTO sales\.loyalty_transactions/);
    expect(txs).toHaveLength(1);
    expect(txs[0].sql).toMatch(/'earn'/);
    expect(txs[0].params[4]).toBe(5);
  });

  it('redeems points and auto-earns on the net total in the same POS sale transaction', async () => {
    const client = makeSaleClient({
      loyaltySettings: { is_enabled: true, points_per_amount: 100, point_value_bdt: 1, min_redeem_points: 50, max_redeem_pct: 50 },
      loyaltyPoints: 100,
    });
    jest.spyOn(pool, 'connect').mockResolvedValue(client);

    const order = await SaleModel.createOrder({
      tenantUuid: TENANT_A,
      businessUuid: BIZ,
      userId: USER_A,
      customerId: CUST,
      loyaltyRedeemPoints: 50,
      items: [{ productId: PROD, quantity: 1, price: 500 }],
      subtotal: 500,
      discountAmount: 50,
      totalAmount: 450,
      paymentMethod: 'cash',
    });

    expect(order.loyalty).toMatchObject({
      redeemed_points: 50,
      redeem_discount: 50,
      earned_points: 4,
      balance_after: 54,
    });
    const txs = client.find(/^INSERT INTO sales\.loyalty_transactions/);
    expect(txs).toHaveLength(2);
    expect(txs[0].sql).toMatch(/'redeem'/);
    expect(txs[0].params[4]).toBe(-50);
    expect(txs[1].sql).toMatch(/'earn'/);
    expect(txs[1].params[4]).toBe(4);
  });

  it('rejects loyaltyRedeemPoints without customerId with 400', async () => {
    await expect(SaleModel.createOrder({
      tenantUuid: TENANT_A,
      businessUuid: BIZ,
      userId: USER_A,
      loyaltyRedeemPoints: 50,
      items: [{ productId: PROD, quantity: 1, price: 500 }],
      subtotal: 500,
      discountAmount: 50,
      totalAmount: 450,
      paymentMethod: 'cash',
    })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rejects loyaltyRedeemPoints exceeding customer balance with 400 and rolls back', async () => {
    const client = makeSaleClient({
      loyaltySettings: { is_enabled: true, points_per_amount: 100, point_value_bdt: 1, min_redeem_points: 50, max_redeem_pct: 50 },
      loyaltyPoints: 20,
    });
    jest.spyOn(pool, 'connect').mockResolvedValue(client);

    await expect(SaleModel.createOrder({
      tenantUuid: TENANT_A,
      businessUuid: BIZ,
      userId: USER_A,
      customerId: CUST,
      loyaltyRedeemPoints: 50,
      items: [{ productId: PROD, quantity: 1, price: 500 }],
      subtotal: 500,
      discountAmount: 50,
      totalAmount: 450,
      paymentMethod: 'cash',
    })).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/^ROLLBACK/)).toHaveLength(1);
  });

  it('does not touch loyalty tables when loyalty is disabled and no points are redeemed', async () => {
    const client = makeSaleClient({
      loyaltySettings: { is_enabled: false, points_per_amount: 100, point_value_bdt: 1, min_redeem_points: 50, max_redeem_pct: 50 },
      loyaltyPoints: 100,
    });
    jest.spyOn(pool, 'connect').mockResolvedValue(client);

    const res = await PromotionModel.settleOrderLoyalty(client, { tenantUuid: TENANT_A, businessUuid: BIZ }, {
      customerUuid: CUST, orderUuid: ORDER_ID, orderSubtotal: 500, orderTotal: 500, redeemPoints: 0, userId: USER_A,
    });
    expect(res).toMatchObject({ redeemed_points: 0, earned_points: 0 });
    expect(client.find(/^INSERT INTO sales\.loyalty_transactions/)).toHaveLength(0);
  });
});

jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const DistributionModel = require('../src/models/DistributionModel');
const JewelleryModel = require('../src/models/JewelleryModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { computeDealerOrder } = require('../src/distribution/distributionRules');
const {
  GRAMS_PER_BHORI,
  bhoriToGrams,
  computeJewelleryQuote,
  computeOldGoldExchange,
} = require('../src/jewellery/jewelleryRules');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';

describe('Distribution & Jewellery pure rules', () => {
  test('computeDealerOrder computes commission and enforces credit limit', () => {
    const order = computeDealerOrder({
      subtotal: 10000,
      commissionRate: 5,
      paidAmount: 2000,
      currentDue: 5000,
      creditLimit: 20000,
    });
    expect(order).toEqual({ subtotal: 10000, commissionAmount: 500, netAmount: 9500, paidAmount: 2000, dueAdded: 7500 });

    expect(() => computeDealerOrder({
      subtotal: 10000,
      commissionRate: 0,
      paidAmount: 0,
      currentDue: 15000,
      creditLimit: 20000,
    })).toThrow();
  });

  test('jewelleryRules calculates BD bhori/gram pricing, making charge, VAT & old-gold exchange', () => {
    expect(bhoriToGrams(1)).toBe(GRAMS_PER_BHORI);
    const quote = computeJewelleryQuote({
      grossWeightGram: 12,
      stoneWeightGram: 0.5,
      ratePerGram: 10000,
      makingCharge: 5000,
      stoneCharge: 1000,
      vatRatePct: 5,
      oldGoldCredit: 20000,
    });
    expect(quote.netWeightGram).toBe(11.5);
    expect(quote.metalValue).toBe(115000);
    expect(quote.vatAmount).toBe(6050);
    expect(quote.netPayable).toBe(107050);

    const exch = computeOldGoldExchange({ grossWeightGram: 10, meltingLossPct: 15, ratePerGram: 9000 });
    expect(exch.netWeightGram).toBe(8.5);
    expect(exch.exchangeValue).toBe(76500);
  });
});

describe('Distribution & Jewellery HTTP routes', () => {
  const app = createApp();
  const token = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue({ tenantUuid: TENANT_A, businessUuid: BIZ_A });
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'enterprise', features: ['distribution', 'precious_metals'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  });

  test('Distribution endpoints work', async () => {
    jest.spyOn(DistributionModel, 'listTerritories').mockResolvedValue([]);
    jest.spyOn(DistributionModel, 'createTerritory').mockResolvedValue({ code: 'DHK-N', name: 'Dhaka North' });
    jest.spyOn(DistributionModel, 'listReps').mockResolvedValue([]);
    jest.spyOn(DistributionModel, 'createRep').mockResolvedValue({ name: 'Kamal' });
    jest.spyOn(DistributionModel, 'listDealers').mockResolvedValue([]);
    jest.spyOn(DistributionModel, 'createDealer').mockResolvedValue({ dealer_code: 'D-01' });
    jest.spyOn(DistributionModel, 'listOrders').mockResolvedValue([]);
    jest.spyOn(DistributionModel, 'createOrder').mockResolvedValue({ order_number: 'DLR-202611-0001' });
    jest.spyOn(DistributionModel, 'createCollection').mockResolvedValue({ receipt_number: 'DCOL-202611-0001' });

    expect((await request(app).get('/api/v1/distribution/territories').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/distribution/territories').set(token).send({ code: 'DHK-N', name: 'Dhaka North' })).status).toBe(201);
    expect((await request(app).get('/api/v1/distribution/reps').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/distribution/reps').set(token).send({ name: 'Kamal', phone: '01711000001' })).status).toBe(201);
    expect((await request(app).get('/api/v1/distribution/dealers').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/distribution/dealers').set(token).send({ dealer_code: 'D-01', name: 'M/S Rahim', phone: '01711000002' })).status).toBe(201);
    expect((await request(app).get('/api/v1/distribution/orders').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/distribution/orders').set(token).send({ dealer_uuid: 'd1', subtotal: 5000 })).status).toBe(201);
    expect((await request(app).post('/api/v1/distribution/collections').set(token).send({ dealer_uuid: 'd1', amount: 1000 })).status).toBe(201);
  });

  test('Jewellery endpoints work', async () => {
    jest.spyOn(JewelleryModel, 'listRates').mockResolvedValue([{ karat: '22K', rate_per_gram: 12000 }]);
    jest.spyOn(JewelleryModel, 'upsertRate').mockResolvedValue({ karat: '22K', rate_per_gram: 12000 });
    jest.spyOn(JewelleryModel, 'listTransactions').mockResolvedValue([]);
    jest.spyOn(JewelleryModel, 'createTransaction').mockResolvedValue({ tx_number: 'JWL-202611-0001', net_payable: 100000 });

    expect((await request(app).get('/api/v1/jewellery/rates').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/jewellery/rates').set(token).send({ karat: '22K', rate_per_gram: 12000 })).status).toBe(201);
    const calc = await request(app).post('/api/v1/jewellery/calculate').set(token).send({ gross_weight_gram: 10, rate_per_gram: 12000, making_charge: 3000 });
    expect(calc.status).toBe(200);
    expect(calc.body.data.metalValue).toBe(120000);
    expect((await request(app).get('/api/v1/jewellery/transactions').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/jewellery/transactions').set(token).send({ customer_name: 'Nadia', gross_weight_gram: 10, rate_per_gram: 12000 })).status).toBe(201);
  });
});

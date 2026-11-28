jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const PurchaseExtraModel = require('../src/models/PurchaseExtraModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { planDebitNote, planLandedCost, allocateLandedCost } = require('../src/purchasing/purchaseExtraRules');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SUP_1 = '51111111-1111-4111-8111-111111111111';
const PO_1 = '61111111-1111-4111-8111-111111111111';
const PROD_1 = '71111111-1111-4111-8111-111111111111';

describe('purchaseExtraRules (pure)', () => {
  test('planDebitNote validates supplier, amount and reason', () => {
    const dn = planDebitNote({ supplier_uuid: SUP_1, amount: 1200, reason: 'Shortage claim', debit_date: '2026-11-28' });
    expect(dn.amount).toBe(1200);
    expect(() => planDebitNote({ supplier_uuid: SUP_1, amount: 0, reason: 'bad' })).toThrow();
    expect(() => planDebitNote({ supplier_uuid: SUP_1, amount: 500, reason: '' })).toThrow();
  });

  test('allocateLandedCost splits freight/customs accurately by value and by quantity', () => {
    const items = [
      { product_uuid: 'a', quantity: 2, unit_cost: 100 }, // value 200 (20%)
      { product_uuid: 'b', quantity: 8, unit_cost: 100 }, // value 800 (80%)
    ];
    const byVal = allocateLandedCost(items, 500, 'by_value');
    expect(byVal[0].allocated_cost).toBe(100);
    expect(byVal[0].landed_unit_cost).toBe(150);
    expect(byVal[1].allocated_cost).toBe(400);
    expect(byVal[1].landed_unit_cost).toBe(150);

    const equal = allocateLandedCost(items, 500, 'equal');
    expect(equal[0].allocated_cost).toBe(250);
    expect(equal[1].allocated_cost).toBe(250);
  });

  test('planLandedCost validates cost type and positive amount', () => {
    const lc = planLandedCost({ cost_type: 'customs', amount: 3000, allocation_method: 'by_quantity' });
    expect(lc.costType).toBe('customs');
    expect(() => planLandedCost({ cost_type: 'invalid', amount: 100 })).toThrow();
  });
});

describe('Purchase extras HTTP routes', () => {
  const app = createApp();
  const token = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue({ tenantUuid: TENANT_A, businessUuid: BIZ_A });
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'byabshayi', features: ['purchasing'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  });

  test('Debit notes, landed costs and product price history endpoints work', async () => {
    jest.spyOn(PurchaseExtraModel, 'listDebitNotes').mockResolvedValue([{ debit_note_number: 'DN-202611-0001', amount: 500 }]);
    jest.spyOn(PurchaseExtraModel, 'createDebitNote').mockResolvedValue({ debit_note_number: 'DN-202611-0001', amount: 500 });
    jest.spyOn(PurchaseExtraModel, 'listLandedCosts').mockResolvedValue({ total_landed_cost: 500, costs: [], allocation: [] });
    jest.spyOn(PurchaseExtraModel, 'addLandedCost').mockResolvedValue({ cost_type: 'freight', amount: 500 });
    jest.spyOn(PurchaseExtraModel, 'getProductPriceHistory').mockResolvedValue([{ po_number: 'PO-1', unit_cost: 100 }]);

    expect((await request(app).get('/api/v1/purchasing/debit-notes').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/purchasing/debit-notes').set(token).send({ supplier_uuid: SUP_1, amount: 500, reason: 'Damaged' })).status).toBe(201);
    expect((await request(app).get(`/api/v1/purchasing/purchase-orders/${PO_1}/landed-costs`).set(token)).status).toBe(200);
    expect((await request(app).post(`/api/v1/purchasing/purchase-orders/${PO_1}/landed-costs`).set(token).send({ cost_type: 'freight', amount: 500 })).status).toBe(201);
    expect((await request(app).get(`/api/v1/purchasing/products/${PROD_1}/price-history`).set(token)).status).toBe(200);
  });
});

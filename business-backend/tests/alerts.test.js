/**
 * Phase 5 S7: the header bell. Items are worked out when asked; nothing is stored. A person sees only
 * what their role and plan let them read, and one source that fails does not hide the others.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const rules = require('../src/notifications/alertRules');
const AlertModel = require('../src/models/AlertModel');
const ApprovalModel = require('../src/models/ApprovalModel');
const InventoryModel = require('../src/models/InventoryModel');
const BatchExpiryModel = require('../src/models/BatchExpiryModel');
const CustomerDuesModel = require('../src/models/CustomerDuesModel');
const PurchasingModel = require('../src/models/PurchasingModel');
const SupplierBillModel = require('../src/models/SupplierBillModel');
const MemberModel = require('../src/models/MemberModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const { bearer, TENANT_A, USER_A, USER_B } = require('./helpers/auth');

const BIZ = 'b1111111-1111-4111-8111-111111111111';
const S = { tenantUuid: TENANT_A, businessUuid: BIZ };
const EVERY_FEATURE = ['inventory', 'batch_expiry', 'khata', 'purchasing'];
const ALL_TYPES = ['approvals', 'low_stock', 'customer_overdue', 'supplier_due', 'expiring_batches'];

afterEach(() => jest.restoreAllMocks());

describe('which alerts a person may see', () => {
  const allowed = (member, features = EVERY_FEATURE) => rules.allowedTypes({ member, features });

  it('the owner sees every kind the plan includes', () => {
    expect(allowed(null)).toEqual(ALL_TYPES);
    expect(allowed(null, ['inventory'])).toEqual(['approvals', 'low_stock']);
  });

  it('a cashier sees no supplier or approval items', () => {
    expect(allowed({ role: 'cashier' })).toEqual(['low_stock', 'customer_overdue', 'expiring_batches']);
  });

  it('only a manager among staff sees approvals', () => {
    expect(allowed({ role: 'manager' })).toEqual(ALL_TYPES);
    expect(allowed({ role: 'staff' })).toEqual(['low_stock', 'supplier_due', 'expiring_batches']);
    expect(allowed({ role: 'accountant' })).toEqual(['low_stock', 'customer_overdue', 'supplier_due', 'expiring_batches']);
  });
});

describe('what the alerts say', () => {
  const stub = () => {
    jest.spyOn(ApprovalModel, 'list').mockResolvedValue([
      { summary: 'ভাড়া', amount: 5000, subject_number: null }, { summary: null, subject_number: 'PO-202611-0002' },
    ]);
    jest.spyOn(InventoryModel, 'listLowStockAlerts').mockResolvedValue([
      { product_name: 'চাল', available_quantity: '2' }, { product_name: 'ডাল', available_quantity: '0' },
      { product_name: 'তেল', available_quantity: '1' }, { product_name: 'লবণ', available_quantity: '1' },
    ]);
    jest.spyOn(CustomerDuesModel, 'ageingReport').mockResolvedValue({
      items: [{ name: 'করিম', overdue: 300, total: 500 }, { name: 'রহিম', overdue: 0, total: 900 }],
    });
    jest.spyOn(PurchasingModel, 'listSupplierBalances').mockResolvedValue({
      items: [
        { supplier_uuid: 's1', name: 'আলম', overdue: 100, total: 100 },
        { supplier_uuid: 's2', name: 'বশির', overdue: 0, total: 700 },
        { supplier_uuid: 's3', name: 'চান', overdue: 0, total: 50 },
      ],
    });
    jest.spyOn(SupplierBillModel, 'list').mockResolvedValue([
      // due and still owed: counted. Not due yet, cancelled, or already paid off: not.
      { supplier_uuid: 's2', supplier_name: 'বশির', bill_number: 'B-1', due_date: '2020-01-01', status: 'recorded' },
      { supplier_uuid: 's3', supplier_name: 'চান', bill_number: 'B-2', due_date: '2999-01-01', status: 'recorded' },
      { supplier_uuid: 's3', supplier_name: 'চান', bill_number: 'B-3', due_date: '2020-01-01', status: 'cancelled' },
      { supplier_uuid: 's9', supplier_name: 'পরিশোধিত', bill_number: 'B-4', due_date: '2020-01-01', status: 'recorded' },
    ]);
    jest.spyOn(BatchExpiryModel, 'listBatches').mockResolvedValue({
      items: [
        { product_name: 'নাপা', batch_number: 'A1', status: 'expired', quantity: 4 },
        { product_name: 'সেকলো', batch_number: 'B2', status: 'expiring_soon', quantity: 2 },
        { product_name: 'শেষ', batch_number: 'C3', status: 'expired', quantity: 0 },
        { product_name: 'ভালো', batch_number: 'D4', status: 'ok', quantity: 9 },
      ],
    });
  };

  it('counts each source, gives up to three examples and says where to go', async () => {
    stub();
    const out = await AlertModel.collect(S, ALL_TYPES);
    const by = Object.fromEntries(out.items.map((i) => [i.type, i]));
    expect(by.approvals.count).toBe(2);
    expect(by.approvals.samples).toEqual(['ভাড়া', 'PO-202611-0002']);
    expect(by.low_stock.count).toBe(4);
    expect(by.low_stock.samples).toHaveLength(3);
    expect(by.customer_overdue).toMatchObject({ count: 1, path: '/business/dashboard/halkhata?tab=ageing' });
    expect(by.supplier_due.count).toBe(2);
    expect(by.supplier_due.samples.join(' ')).toContain('আলম');
    expect(by.supplier_due.samples.join(' ')).toContain('বশির');
    expect(by.expiring_batches.count).toBe(2);
    expect(out.total).toBe(11);
    expect(out.failed).toEqual([]);
    out.items.forEach((i) => expect(i.title).toBeTruthy());
    expect(ApprovalModel.list).toHaveBeenCalledWith(S, expect.objectContaining({ status: 'pending' }));
  });

  it('leaves out what has nothing, and asks only the allowed sources', async () => {
    stub();
    ApprovalModel.list.mockResolvedValue([]);
    const out = await AlertModel.collect(S, ['approvals', 'customer_overdue']);
    expect(out.items.map((i) => i.type)).toEqual(['customer_overdue']);
    expect(InventoryModel.listLowStockAlerts).not.toHaveBeenCalled();
    expect(PurchasingModel.listSupplierBalances).not.toHaveBeenCalled();
  });

  it('shows the rest when one source fails, and names the failed one', async () => {
    stub();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    InventoryModel.listLowStockAlerts.mockRejectedValue(new Error('boom'));
    const out = await AlertModel.collect(S, ['low_stock', 'expiring_batches']);
    expect(out.items.map((i) => i.type)).toEqual(['expiring_batches']);
    expect(out.failed).toEqual(['low_stock']);
  });
});

describe('GET /api/v1/alerts', () => {
  beforeEach(() => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ);
    jest.spyOn(AlertModel, 'collect').mockResolvedValue({ total: 0, items: [], failed: [] });
  });

  it('answers the owner with every kind', async () => {
    const res = await request(createApp()).get('/api/v1/alerts').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ total: 0, items: [], failed: [] });
    expect(AlertModel.collect).toHaveBeenCalledWith(S, ALL_TYPES);
  });

  it('answers a cashier without supplier or approval items', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({ tenant_uuid: TENANT_A, business_uuid: BIZ, role: 'cashier' });
    const res = await request(createApp()).get('/api/v1/alerts').set(bearer(USER_B, 'customer'));
    expect(res.status).toBe(200);
    expect(AlertModel.collect).toHaveBeenCalledWith(S, ['low_stock', 'customer_overdue', 'expiring_batches']);
  });

  it('refuses someone who is not the owner, platform side or staff', async () => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(null);
    const res = await request(createApp()).get('/api/v1/alerts').set(bearer(USER_B, 'customer'));
    expect(res.status).toBe(403);
    expect(AlertModel.collect).not.toHaveBeenCalled();
  });

  it('needs a login', async () => {
    expect((await request(createApp()).get('/api/v1/alerts')).status).toBe(401);
  });
});

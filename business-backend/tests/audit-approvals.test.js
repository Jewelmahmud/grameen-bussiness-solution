jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const approvalRules = require('../src/auth/approvalRules');
const AuditLogModel = require('../src/models/AuditLogModel');
const TenantContext = require('../src/utils/tenantContext');
const MemberModel = require('../src/models/MemberModel');
const SafeQuery = require('../src/utils/safeQuery');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };

afterEach(() => jest.restoreAllMocks());

describe('approvalRules discount override checks', () => {
  it('allows owners/managers any valid discount and flags audit when above limit', () => {
    expect(approvalRules.evaluateDiscountOverride({
      role: 'owner', subtotal: 1000, discountAmount: 200, maxCashierDiscountPct: 5,
    })).toMatchObject({ allowed: true, needsAudit: true, discountPct: 20 });

    expect(approvalRules.evaluateDiscountOverride({
      role: 'cashier', subtotal: 1000, discountAmount: 40, maxCashierDiscountPct: 5,
    })).toMatchObject({ allowed: true, needsAudit: false, discountPct: 4 });
  });

  it('blocks cashier above limit unless approved or reason given', () => {
    const blocked = approvalRules.evaluateDiscountOverride({
      role: 'cashier', subtotal: 1000, discountAmount: 100, maxCashierDiscountPct: 5,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.code).toBe('DISCOUNT_OVERRIDE_REQUIRED');

    const overridden = approvalRules.evaluateDiscountOverride({
      role: 'cashier', subtotal: 1000, discountAmount: 100, maxCashierDiscountPct: 5,
      overrideReason: 'নিয়মিত ক্রেতা', approvedByManager: true,
    });
    expect(overridden).toMatchObject({ allowed: true, needsAudit: true });
  });
});

describe('AuditLogModel & Routes', () => {
  it('GET /api/v1/audit-logs allows owner/manager and blocks cashier with 403', async () => {
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    jest.spyOn(AuditLogModel, 'list').mockResolvedValue([{ audit_uuid: 'a-1', action: 'pos_discount_override' }]);

    const app = createApp();
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(null);
    const ok = await request(app).get('/api/v1/audit-logs').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(ok.status).toBe(200);
    expect(ok.body.data).toHaveLength(1);

    MemberModel.findActiveByUser.mockResolvedValue({
      member_uuid: 'm-1', tenant_uuid: TENANT_A, business_uuid: BIZ_A, role: 'cashier', status: 'active',
    });
    const denied = await request(app).get('/api/v1/audit-logs').set(bearer(USER_A, 'saas_user'));
    expect(denied.status).toBe(403);
  });

  it('POST /api/v1/audit-logs/discount-check enforces limit and logs overrides', async () => {
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({
      member_uuid: 'm-1', tenant_uuid: TENANT_A, business_uuid: BIZ_A, role: 'cashier', status: 'active',
    });
    jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ settings: { max_cashier_discount_pct: 5 } }] });
    const recSpy = jest.spyOn(AuditLogModel, 'record').mockResolvedValue({ audit_uuid: 'aud-1' });

    const app = createApp();
    const denied = await request(app)
      .post('/api/v1/audit-logs/discount-check')
      .set(bearer(USER_A, 'saas_user'))
      .send({ subtotal: 1000, discount_amount: 150 });
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('DISCOUNT_OVERRIDE_REQUIRED');

    MemberModel.findActiveByUser.mockResolvedValue(null);
    const allowed = await request(app)
      .post('/api/v1/audit-logs/discount-check')
      .set(bearer(USER_A, 'grameen_business_tenant'))
      .send({ subtotal: 1000, discount_amount: 150, reason: 'ঈদ অফার' });
    expect(allowed.status).toBe(200);
    expect(recSpy).toHaveBeenCalled();
  });
});

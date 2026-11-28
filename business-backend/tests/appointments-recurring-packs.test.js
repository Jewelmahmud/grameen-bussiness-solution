jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const AppointmentModel = require('../src/models/AppointmentModel');
const RecurringBillingModel = require('../src/models/RecurringBillingModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const {
  planBooking,
  validateBookingTransition,
  computeNextBillingDate,
  planRecurringPlan,
} = require('../src/appointments/appointmentRules');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';

describe('appointmentRules & recurring billing (pure)', () => {
  test('planBooking and validateBookingTransition enforce queue rules', () => {
    const b = planBooking({ customer_name: 'Sadia', service_name: 'Haircut', fee: 500, booking_date: '2026-11-28' });
    expect(b.fee).toBe(500);
    expect(() => validateBookingTransition('waiting', 'in_service')).not.toThrow();
    expect(() => validateBookingTransition('in_service', 'completed')).not.toThrow();
    expect(() => validateBookingTransition('completed', 'waiting')).toThrow();
  });

  test('computeNextBillingDate advances weekly/monthly/quarterly/yearly accurately', () => {
    expect(computeNextBillingDate('2026-11-01', 'weekly')).toBe('2026-11-08');
    expect(computeNextBillingDate('2026-11-01', 'monthly')).toBe('2026-12-01');
    expect(computeNextBillingDate('2026-11-01', 'quarterly')).toBe('2027-02-01');
    expect(computeNextBillingDate('2026-11-01', 'yearly')).toBe('2027-11-01');
  });

  test('planRecurringPlan validates interval and amount', () => {
    expect(planRecurringPlan({ name: 'Gym Monthly', billing_interval: 'monthly', amount: 1500 })).toMatchObject({ amount: 1500 });
    expect(() => planRecurringPlan({ name: 'Bad', billing_interval: 'daily', amount: 100 })).toThrow();
  });
});

describe('Appointments & Recurring Billing HTTP routes', () => {
  const app = createApp();
  const token = bearer(USER_A, 'grameen_business_tenant');

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue({ tenantUuid: TENANT_A, businessUuid: BIZ_A });
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'enterprise', features: ['appointments', 'recurring_billing'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
  });

  test('Appointment queue & recurring billing routes work', async () => {
    jest.spyOn(AppointmentModel, 'listBookings').mockResolvedValue([{ token_number: 'Q-001', status: 'waiting' }]);
    jest.spyOn(AppointmentModel, 'createBooking').mockResolvedValue({ token_number: 'Q-001' });
    jest.spyOn(AppointmentModel, 'updateStatus').mockResolvedValue({ status: 'completed' });
    jest.spyOn(RecurringBillingModel, 'listPlans').mockResolvedValue([]);
    jest.spyOn(RecurringBillingModel, 'createPlan').mockResolvedValue({ name: 'Monthly' });
    jest.spyOn(RecurringBillingModel, 'listSubscriptions').mockResolvedValue([]);
    jest.spyOn(RecurringBillingModel, 'createSubscription').mockResolvedValue({ status: 'active' });
    jest.spyOn(RecurringBillingModel, 'listInvoices').mockResolvedValue([]);
    jest.spyOn(RecurringBillingModel, 'generateInvoice').mockResolvedValue({ invoice_number: 'REC-202611-0001' });
    jest.spyOn(RecurringBillingModel, 'markInvoicePaid').mockResolvedValue({ status: 'paid' });

    expect((await request(app).get('/api/v1/appointments/bookings').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/appointments/bookings').set(token).send({ customer_name: 'Sadia', service_name: 'Cut' })).status).toBe(201);
    expect((await request(app).patch('/api/v1/appointments/bookings/b1/status').set(token).send({ status: 'completed' })).status).toBe(200);
    expect((await request(app).get('/api/v1/recurring/plans').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/recurring/plans').set(token).send({ name: 'Monthly', amount: 1000 })).status).toBe(201);
    expect((await request(app).get('/api/v1/recurring/subscriptions').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/recurring/subscriptions').set(token).send({ plan_uuid: 'p1', customer_name: 'Karim' })).status).toBe(201);
    expect((await request(app).get('/api/v1/recurring/invoices').set(token)).status).toBe(200);
    expect((await request(app).post('/api/v1/recurring/subscriptions/s1/bill').set(token).send({})).status).toBe(201);
    expect((await request(app).patch('/api/v1/recurring/invoices/i1/pay').set(token).send({})).status).toBe(200);
  });
});

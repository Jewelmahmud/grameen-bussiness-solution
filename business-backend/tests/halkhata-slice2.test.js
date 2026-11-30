/**
 * Halkhata slice 2 (design 2026-11-28 §3): events, invitations and settings per business on the
 * dues ledger, and a customer's earlier due in the books.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const SafeQuery = require('../src/utils/safeQuery');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const CustomerDuesModel = require('../src/models/CustomerDuesModel');
const CustomerModel = require('../src/models/CustomerModel');
const HalkhataEventModel = require('../src/models/HalkhataEventModel');
const HalkhataSettingsModel = require('../src/models/HalkhataSettingsModel');
const OpeningDueModel = require('../src/models/OpeningDueModel');
const SmsModel = require('../src/models/SmsModel');
const Bookkeeper = require('../src/finance/bookkeeper');
const reminderService = require('../src/sms/reminderService');
const invitationService = require('../src/sms/invitationService');
const mimsms = require('../src/sms/mimsms');
const rules = require('../src/sales/halkhataRules');
const posting = require('../src/finance/postingRules');
const { ACCOUNT } = require('../src/finance/defaultChart');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
const SCOPE = { tenantUuid: TENANT_A, businessUuid: BIZ };
const C = '99999999-9999-4999-8999-999999999991';
const C2 = '99999999-9999-4999-8999-999999999992';
const E = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const I = '12121212-1212-4121-8121-121212121212';
const TODAY = '2026-11-28';
const bad = expect.objectContaining({ statusCode: 400 });

beforeEach(() => {
  jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ);
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
});
afterEach(() => jest.restoreAllMocks());
const useClient = (client) => jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(client));

// ── Rules ────────────────────────────────────────────────────────────────────
describe('halkhataRules.planEvent', () => {
  it('needs a name and a real date', () => {
    expect(() => rules.planEvent({ event_date: TODAY })).toThrow(bad);
    expect(() => rules.planEvent({ event_name: 'x' })).toThrow(bad);
    expect(() => rules.planEvent({ event_name: 'x', event_date: '2026-02-30' })).toThrow(bad);
    expect(() => rules.planEvent({ event_name: 'x', event_date: TODAY, event_time: '25:00' })).toThrow(bad);
    expect(() => rules.planEvent({ event_name: 'x', event_date: TODAY, treat_budget: -1 })).toThrow(bad);
  });
  it('returns a clean event', () => {
    expect(rules.planEvent({ event_name: ' হালখাতা ১৪৩৩ ', event_date: '2027-04-15', event_time: '17:30', venue: 'দোকান', invitation_message: '', treat_budget: '2000' }))
      .toEqual({ name: 'হালখাতা ১৪৩৩', date: '2027-04-15', time: '17:30', venue: 'দোকান', message: null, treatBudget: 2000 });
  });
  it('lets an event move only forward', () => {
    expect(rules.planEventUpdate({ status: 'planned' }, { status: 'active' })).toEqual({ status: 'active' });
    expect(rules.planEventUpdate({ status: 'active' }, { status: 'completed' })).toEqual({ status: 'completed' });
    expect(() => rules.planEventUpdate({ status: 'completed' }, { status: 'planned' })).toThrow(bad);
    expect(() => rules.planEventUpdate({ status: 'cancelled' }, { venue: 'x' })).toThrow(bad);
    expect(() => rules.planEventUpdate({ status: 'planned' }, { status: 'nope' })).toThrow(bad);
    expect(() => rules.planEventUpdate({ status: 'planned' }, {})).toThrow(bad);
    expect(rules.planEventUpdate({ status: 'planned' }, { event_date: '2027-04-16', venue: '' })).toEqual({ date: '2027-04-16', venue: null });
  });
  it('plans attendance with or without money', () => {
    expect(rules.planAttendance({})).toEqual({ amount: 0, method: 'cash', treat: null, advance: false });
    expect(rules.planAttendance({ amount: '250.5', method: 'mobile_banking', treat_received: 'মিষ্টি' }))
      .toEqual({ amount: 250.5, method: 'mobile_banking', treat: 'মিষ্টি', advance: false });
    expect(() => rules.planAttendance({ amount: -5 })).toThrow(bad);
    expect(() => rules.planAttendance({ amount: 'x' })).toThrow(bad);
  });
  it('keeps only the settings the app acts on', () => {
    expect(rules.planSettings({ invitation_message: ' আসুন {name} ', reminder_message: '', treat_budget_per_customer: 50, enable_auto_invitation: true }))
      .toEqual({ invitationMessage: 'আসুন {name}', reminderMessage: null, treatBudget: 50 });
    expect(() => rules.planSettings({ treat_budget_per_customer: -1 })).toThrow(bad);
    expect(() => rules.planSettings({ invitation_message: 'x'.repeat(501) })).toThrow(bad);
  });
});

// ── Events ───────────────────────────────────────────────────────────────────
describe('HalkhataEventModel', () => {
  it('lists only this business, with counts from the invitations and text dates', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ event_uuid: E, invited: '2', attended: '1', collected: '300', treat_budget: '100' }] });
    const rows = await HalkhataEventModel.list(SCOPE, {});
    const sql = spy.mock.calls[0][0].replace(/\s+/g, ' ');
    expect(sql).toMatch(/e\.tenant_uuid = \$1 AND e\.business_uuid = \$2/);
    expect(sql).toMatch(/event_date::text AS event_date/);
    expect(spy.mock.calls[0][1].slice(0, 2)).toEqual([TENANT_A, BIZ]);
    expect(rows[0]).toMatchObject({ invited: 2, attended: 1, collected: 300, treat_budget: 100 });
  });

  it('creates an event for the business', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ event_uuid: E, status: 'planned' }] });
    await HalkhataEventModel.create(SCOPE, { event_name: 'হালখাতা', event_date: TODAY }, USER_A);
    expect(spy.mock.calls[0][1].slice(0, 2)).toEqual([TENANT_A, BIZ]);
  });

  it('answers 404 for an event of another business', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    await expect(HalkhataEventModel.get(SCOPE, E)).rejects.toMatchObject({ statusCode: 404 });
    await expect(HalkhataEventModel.get(SCOPE, 'x')).rejects.toMatchObject({ statusCode: 400 });
  });

  function inviteDb({ status = 'planned', dues = { [C]: '500' }, existing = [] } = {}) {
    const client = fakeClient([
      [/FROM finance\.halkhata_events .* FOR UPDATE/, status ? [{ event_uuid: E, status }] : []],
      [/AS due FROM sales\.tenant_customers/, (p) => Object.entries(dues).filter(([id]) => p[2].includes(id)).map(([user_uuid, due]) => ({ user_uuid, due }))],
      [/^INSERT INTO finance\.halkhata_invitations/, (p) => (existing.includes(p[3]) ? [] : [{ invitation_uuid: I }])],
    ]);
    useClient(client);
    return client;
  }

  it('invites customers of the business with the due of that moment, once each', async () => {
    const client = inviteDb({ dues: { [C]: '500', [C2]: '0' }, existing: [C2] });
    const res = await HalkhataEventModel.invite(SCOPE, E, { customer_uuids: [C, C2, I] }, USER_A);
    expect(res.invited).toBe(1);
    expect(res.skipped).toEqual(expect.arrayContaining([
      { customer_uuid: C2, reason: 'already_invited' }, { customer_uuid: I, reason: 'not_a_customer' },
    ]));
    const insert = client.find(/^INSERT INTO finance\.halkhata_invitations/)[0];
    expect(insert.params).toEqual(expect.arrayContaining([TENANT_A, BIZ, E, C, 500]));
    expect(insert.sql).toMatch(/ON CONFLICT \(event_uuid, user_uuid\) DO NOTHING/);
  });

  it('does not invite to a finished or unknown event', async () => {
    inviteDb({ status: 'completed' });
    await expect(HalkhataEventModel.invite(SCOPE, E, { customer_uuids: [C] }, USER_A)).rejects.toMatchObject({ statusCode: 400 });
    inviteDb({ status: null });
    await expect(HalkhataEventModel.invite(SCOPE, E, { customer_uuids: [C] }, USER_A)).rejects.toMatchObject({ statusCode: 404 });
    await expect(HalkhataEventModel.invite(SCOPE, E, { customer_uuids: [] }, USER_A)).rejects.toMatchObject({ statusCode: 400 });
  });

  function attendDb({ inv = { invitation_uuid: I, user_uuid: C, status: 'pending', event_status: 'active' } } = {}) {
    const client = fakeClient([[/FROM finance\.halkhata_invitations i JOIN finance\.halkhata_events e .* FOR UPDATE/, inv ? [inv] : []]]);
    useClient(client);
    return client;
  }

  it('takes money through the dues collection inside the same transaction', async () => {
    const client = attendDb();
    const collect = jest.spyOn(CustomerDuesModel, 'collectIn').mockResolvedValue({ payment_uuid: 'pay-1', payment_number: 'PAY-1', amount: 200, new_due: 300 });
    const res = await HalkhataEventModel.attend(SCOPE, I, { amount: 200, treat_received: 'মিষ্টি' }, USER_A);
    expect(collect).toHaveBeenCalledWith(client, SCOPE, expect.objectContaining({ customer_uuid: C, amount: 200, method: 'cash' }), USER_A);
    const update = client.find(/^UPDATE finance\.halkhata_invitations/)[0];
    expect(update.params).toEqual(expect.arrayContaining([200, 'pay-1', 'মিষ্টি', I]));
    expect(res).toEqual({ invitation_uuid: I, status: 'attended', amount_paid: 200, payment_number: 'PAY-1', new_due: 300 });
  });

  it('records a visit without money, and only once', async () => {
    attendDb();
    const collect = jest.spyOn(CustomerDuesModel, 'collectIn');
    const res = await HalkhataEventModel.attend(SCOPE, I, {}, USER_A);
    expect(collect).not.toHaveBeenCalled();
    expect(res).toMatchObject({ amount_paid: 0, payment_number: null });
    attendDb({ inv: { invitation_uuid: I, user_uuid: C, status: 'attended', event_status: 'active' } });
    await expect(HalkhataEventModel.attend(SCOPE, I, {}, USER_A)).rejects.toMatchObject({ statusCode: 409 });
    attendDb({ inv: { invitation_uuid: I, user_uuid: C, status: 'pending', event_status: 'cancelled' } });
    await expect(HalkhataEventModel.attend(SCOPE, I, {}, USER_A)).rejects.toMatchObject({ statusCode: 400 });
    attendDb({ inv: null });
    await expect(HalkhataEventModel.attend(SCOPE, I, {}, USER_A)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('HalkhataSettingsModel', () => {
  it('answers defaults until something is saved', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    const s = await HalkhataSettingsModel.get(SCOPE);
    expect(s).toMatchObject({ is_default: true, treat_budget_per_customer: 0 });
    expect(s.invitation_message).toBe(rules.DEFAULT_INVITATION_MESSAGE);
    expect(s.reminder_message).toContain('{due}');
  });
  it('saves one row per business', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ invitation_message: 'a', reminder_message: null, treat_budget_per_customer: '50' }] });
    const s = await HalkhataSettingsModel.save(SCOPE, { invitation_message: 'a', treat_budget_per_customer: 50 }, USER_A);
    expect(spy.mock.calls[0][0]).toMatch(/ON CONFLICT \(tenant_uuid, business_uuid\) DO UPDATE/);
    expect(s).toMatchObject({ invitation_message: 'a', treat_budget_per_customer: 50, is_default: false });
  });
});

describe('reminders use the saved message', () => {
  it('takes the shop reminder message when none is typed', async () => {
    jest.spyOn(HalkhataSettingsModel, 'get').mockResolvedValue({ reminder_message: 'বাকি {due}' });
    jest.spyOn(CustomerDuesModel, 'ageingReport').mockResolvedValue({ items: [] });
    jest.spyOn(SmsModel, 'businessName').mockResolvedValue('x');
    jest.spyOn(SmsModel, 'remindedOn').mockResolvedValue(new Set());
    jest.spyOn(SmsModel, 'usedThisMonth').mockResolvedValue(0);
    const res = await reminderService.preview(SCOPE, { limits: {} }, {});
    expect(res.template).toBe('বাকি {due}');
  });
});

describe('invitationService.send', () => {
  const event = {
    event_uuid: E, event_name: 'হালখাতা', event_date: '2027-04-15', venue: 'দোকান', status: 'planned', message: null,
    invitations: [
      { invitation_uuid: I, user_uuid: C, name: 'রহিম', phone: '01712345678', status: 'pending', current_due: 500, invitation_code: 'HK-1', sent_at: null },
      { invitation_uuid: 'x', user_uuid: C2, name: 'করিম', phone: '1', status: 'pending', current_due: 0, invitation_code: 'HK-2', sent_at: null },
    ],
  };
  it('needs the gateway', async () => {
    jest.spyOn(mimsms, 'isConfigured').mockReturnValue(false);
    await expect(invitationService.send(SCOPE, { limits: {} }, E, {}, USER_A)).rejects.toMatchObject({ statusCode: 503 });
  });
  it('sends the invitation text to those not yet invited by SMS and marks only the accepted ones', async () => {
    jest.spyOn(mimsms, 'isConfigured').mockReturnValue(true);
    jest.spyOn(HalkhataEventModel, 'get').mockResolvedValue(event);
    jest.spyOn(HalkhataSettingsModel, 'get').mockResolvedValue({ invitation_message: 'প্রিয় {name}, {date}-এ আসুন ({business}) {code}' });
    jest.spyOn(SmsModel, 'businessName').mockResolvedValue('দোকান');
    const deliver = jest.spyOn(reminderService, 'deliver').mockResolvedValue([{ customer_uuid: C, status: 'sent' }]);
    const mark = jest.spyOn(HalkhataEventModel, 'markSent').mockResolvedValue();
    const res = await invitationService.send(SCOPE, { limits: {} }, E, {}, USER_A);
    const [, , items, opts] = deliver.mock.calls[0];
    expect(items).toHaveLength(1);
    expect(items[0].message).toBe('প্রিয় রহিম, 2027-04-15-এ আসুন (দোকান) HK-1');
    expect(opts).toMatchObject({ purpose: 'halkhata_invitation', referenceUuid: E });
    expect(mark).toHaveBeenCalledWith(SCOPE, E, [C]);
    expect(res).toMatchObject({ sent: 1, skipped: 1 });
  });
  it('refuses a cancelled event', async () => {
    jest.spyOn(mimsms, 'isConfigured').mockReturnValue(true);
    jest.spyOn(HalkhataEventModel, 'get').mockResolvedValue({ ...event, status: 'cancelled' });
    await expect(invitationService.send(SCOPE, { limits: {} }, E, {}, USER_A)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('invitationService.describe', () => {
  const event = {
    event_uuid: E, event_date: '2027-04-15', venue: 'দোকান', status: 'planned', message: null,
    invitations: [{ invitation_uuid: I, user_uuid: C, name: 'রহিম', phone: '01712345678', status: 'pending', current_due: 500, invitation_code: 'HK-1' }],
  };
  beforeEach(() => {
    jest.spyOn(HalkhataEventModel, 'get').mockResolvedValue(event);
    jest.spyOn(HalkhataSettingsModel, 'get').mockResolvedValue({ invitation_message: '{name} {business} {date} {venue} {code}' });
    jest.spyOn(SmsModel, 'businessName').mockResolvedValue('দোকানঘর');
  });

  it('gives each invitation the text it would be sent, and says whether the gateway is set up', async () => {
    jest.spyOn(mimsms, 'isConfigured').mockReturnValue(false);
    const res = await invitationService.describe(SCOPE, E);
    expect(res.sms_configured).toBe(false);
    expect(res.invitations[0]).toMatchObject({ invitation_uuid: I, message: 'রহিম দোকানঘর 2027-04-15 দোকান HK-1' });
  });

  it("uses the event's own message when it has one", async () => {
    jest.spyOn(mimsms, 'isConfigured').mockReturnValue(true);
    HalkhataEventModel.get.mockResolvedValue({ ...event, message: 'আসুন {name}' });
    const res = await invitationService.describe(SCOPE, E);
    expect(res).toMatchObject({ sms_configured: true, invitations: [{ message: 'আসুন রহিম' }] });
  });
});

// ── Earlier dues in the books ────────────────────────────────────────────────
describe('earlier due posting', () => {
  it('is Dr receivable / Cr owner equity', () => {
    const e = posting.customerOpeningDueEntry({ name: 'রহিম', date: TODAY, amount: 500 });
    expect(e.referenceType).toBe('customer_opening_due');
    expect(e.lines).toEqual([
      { code: ACCOUNT.RECEIVABLE, debit: 500, credit: 0 },
      { code: ACCOUNT.EQUITY, debit: 0, credit: 500 },
    ]);
    expect(posting.customerOpeningDueEntry({ name: 'x', date: TODAY, amount: 0 })).toBeNull();
  });

  it('is posted when a customer with an earlier due is added', async () => {
    const client = fakeClient([
      [/COUNT\(\*\)/, [{ cnt: '0' }]],
      [/^INSERT INTO sales\.tenant_customers/, [{}]],
      [/^SELECT tc\.|^SELECT .* FROM sales\.tenant_customers tc JOIN sales\.customers/, [{ user_uuid: C }]],
    ]);
    useClient(client);
    const record = jest.spyOn(Bookkeeper, 'recordCustomerOpeningDue').mockResolvedValue(null);
    await CustomerModel.createCustomer(SCOPE, { name: 'রহিম', opening_due: 500 }, USER_A);
    expect(record).toHaveBeenCalledWith(client, SCOPE, expect.objectContaining({ amount: 500, name: 'রহিম', userId: USER_A }));
    record.mockClear();
    await CustomerModel.createCustomer(SCOPE, { name: 'করিম' }, USER_A);
    expect(record).not.toHaveBeenCalled();
  });

  const unposted = [{ customer_uuid: C, name: 'রহিম', phone: '017', opening_due: '500' }, { customer_uuid: C2, name: 'করিম', phone: '018', opening_due: '90.5' }];

  it('lists the earlier dues that are not in the books yet', async () => {
    jest.spyOn(Bookkeeper, 'enabled').mockResolvedValue(true);
    const spy = jest.spyOn(SafeQuery, 'execute').mockImplementation(async (sql) => (
      /chart_of_accounts/.test(sql) ? { rows: [{ opening_balance: '1000' }] } : { rows: unposted }
    ));
    useClient(fakeClient([]));
    const res = await OpeningDueModel.status(SCOPE);
    expect(res).toMatchObject({ accounting_enabled: true, total_unposted: 590.5, receivable_opening_balance: 1000 });
    expect(res.customers).toHaveLength(2);
    expect(spy.mock.calls[0][0]).toMatch(/NOT EXISTS[\s\S]*customer_opening_due/);
  });

  it('posts the chosen ones once, under a lock', async () => {
    jest.spyOn(Bookkeeper, 'enabled').mockResolvedValue(true);
    const record = jest.spyOn(Bookkeeper, 'recordCustomerOpeningDue').mockResolvedValue({ entry_uuid: 'e' });
    const client = fakeClient([[/FROM sales\.tenant_customers tc/, [unposted[1]]]]);
    useClient(client);
    const res = await OpeningDueModel.post(SCOPE, { customer_uuids: [C2] }, USER_A);
    expect(client.sqls()[0]).toMatch(/pg_advisory_xact_lock/);
    expect(record).toHaveBeenCalledTimes(1);
    expect(res).toEqual({ posted: 1, total: 90.5 });
  });

  it('refuses when the plan has no accounting', async () => {
    jest.spyOn(Bookkeeper, 'enabled').mockResolvedValue(false);
    useClient(fakeClient([]));
    await expect(OpeningDueModel.post(SCOPE, {}, USER_A)).rejects.toMatchObject({ statusCode: 400 });
  });
});

// ── Routes and migration ─────────────────────────────────────────────────────
describe('halkhata slice 2 routes', () => {
  const owner = () => bearer(USER_A, 'grameen_business_tenant');
  const base = '/api/v1/finance/halkhata';
  beforeEach(() => { jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN); });

  it('covers events, invitations, attendance and settings for the active business', async () => {
    const list = jest.spyOn(HalkhataEventModel, 'list').mockResolvedValue([]);
    const create = jest.spyOn(HalkhataEventModel, 'create').mockResolvedValue({ event_uuid: E });
    const describeEvent = jest.spyOn(invitationService, 'describe').mockResolvedValue({ event_uuid: E });
    const update = jest.spyOn(HalkhataEventModel, 'update').mockResolvedValue({ event_uuid: E });
    const invite = jest.spyOn(HalkhataEventModel, 'invite').mockResolvedValue({ invited: 1, skipped: [] });
    const send = jest.spyOn(invitationService, 'send').mockResolvedValue({ sent: 1 });
    const attend = jest.spyOn(HalkhataEventModel, 'attend').mockResolvedValue({ status: 'attended' });
    jest.spyOn(HalkhataSettingsModel, 'get').mockResolvedValue({ is_default: true });
    const save = jest.spyOn(HalkhataSettingsModel, 'save').mockResolvedValue({ is_default: false });
    const app = createApp();

    expect((await request(app).get(`${base}/events`).set(owner())).status).toBe(200);
    expect(list.mock.calls[0][0]).toEqual(SCOPE);
    expect((await request(app).post(`${base}/events`).set(owner()).send({ event_name: 'x', event_date: TODAY })).status).toBe(201);
    expect(create).toHaveBeenCalled();
    expect((await request(app).get(`${base}/events/${E}`).set(owner())).status).toBe(200);
    expect(describeEvent).toHaveBeenCalledWith(SCOPE, E);
    expect((await request(app).put(`${base}/events/${E}`).set(owner()).send({ status: 'active' })).status).toBe(200);
    expect(update).toHaveBeenCalledWith(SCOPE, E, expect.objectContaining({ status: 'active' }));
    expect((await request(app).post(`${base}/events/${E}/invitations`).set(owner()).send({ customer_uuids: [C] })).status).toBe(201);
    expect(invite).toHaveBeenCalledWith(SCOPE, E, expect.objectContaining({ customer_uuids: [C] }), USER_A);
    expect((await request(app).post(`${base}/events/${E}/send-sms`).set(owner()).send({})).status).toBe(200);
    expect(send).toHaveBeenCalledWith(SCOPE, expect.anything(), E, expect.anything(), USER_A);
    expect((await request(app).post(`${base}/invitations/${I}/attend`).set(owner()).send({ amount: 10 })).status).toBe(200);
    expect(attend).toHaveBeenCalledWith(SCOPE, I, expect.objectContaining({ amount: 10 }), USER_A);
    expect((await request(app).get(`${base}/settings`).set(owner())).status).toBe(200);
    expect((await request(app).put(`${base}/settings`).set(owner()).send({ invitation_message: 'a' })).status).toBe(200);
    expect(save).toHaveBeenCalled();
  });

  it('lists and posts earlier dues', async () => {
    jest.spyOn(OpeningDueModel, 'status').mockResolvedValue({ customers: [] });
    const post = jest.spyOn(OpeningDueModel, 'post').mockResolvedValue({ posted: 0, total: 0 });
    const app = createApp();
    expect((await request(app).get(`${base}/opening-dues`).set(owner())).status).toBe(200);
    expect((await request(app).post(`${base}/opening-dues/post`).set(owner()).send({})).status).toBe(200);
    expect(post).toHaveBeenCalledWith(SCOPE, expect.anything(), USER_A);
  });

  it('needs a login', async () => {
    expect((await request(createApp()).get(`${base}/events`)).status).toBe(401);
  });
});

describe('migration 018', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'migrations', '018_halkhata_per_business.sql'), 'utf8');
  it('adds the business to events and invitations and a settings row per business', () => {
    expect(sql).toMatch(/ALTER TABLE finance\.halkhata_events\s+ADD COLUMN IF NOT EXISTS business_uuid UUID/);
    expect(sql).toMatch(/ALTER TABLE finance\.halkhata_invitations\s+ADD COLUMN IF NOT EXISTS business_uuid UUID/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS \w+\s+ON finance\.halkhata_invitations\s*\(event_uuid, user_uuid\)/);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS finance\.halkhata_business_settings/);
    expect(sql).toMatch(/PRIMARY KEY \(tenant_uuid, business_uuid\)/);
    expect(sql).not.toMatch(/DROP (TABLE|COLUMN)/i);
  });
});

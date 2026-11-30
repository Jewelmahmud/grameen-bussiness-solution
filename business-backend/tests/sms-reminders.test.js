/**
 * SMS due reminders through MiMSMS (design 2026-11-28 §2). The gateway is the only thing faked:
 * its HTTP shapes are the ones in https://apidoc.mimsms.com (API v2).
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
const SmsModel = require('../src/models/SmsModel');
const HalkhataSettingsModel = require('../src/models/HalkhataSettingsModel');
const mimsms = require('../src/sms/mimsms');
const rules = require('../src/sms/smsRules');
const reminderService = require('../src/sms/reminderService');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
const SCOPE = { tenantUuid: TENANT_A, businessUuid: BIZ };
const C1 = '99999999-9999-4999-8999-999999999991';
const C2 = '99999999-9999-4999-8999-999999999992';
const C3 = '99999999-9999-4999-8999-999999999993';
const UNLIMITED = { limits: { sms_per_month: null } };
const CONFIG = { MIMSMS_USERNAME: 'shop@example.com', MIMSMS_API_KEY: 'KEY123', MIMSMS_SENDER_NAME: '8809600000000' };

const saved = {};
const configure = (on = true) => Object.keys(CONFIG).forEach((k) => {
  if (on) process.env[k] = CONFIG[k]; else delete process.env[k];
});

beforeAll(() => Object.keys(CONFIG).forEach((k) => { saved[k] = process.env[k]; }));
afterAll(() => Object.keys(CONFIG).forEach((k) => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }));
beforeEach(() => {
  configure(false);
  jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ);
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
});
afterEach(() => { jest.restoreAllMocks(); delete global.fetchMock; });

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const SUCCESS = {
  statusCode: '200', status: 'Success', trxnId: 'BRN1', responseResult: 'SMS Send Successfully', numberQty: '1',
  success_Data: [{ mobNumber: '8801712345678', trackingId: 'TRK1', sms_Count: 1, lang_Type: 'Unicode' }],
};

describe('mimsms client', () => {
  it('is configured only when all three settings are present', () => {
    expect(mimsms.isConfigured()).toBe(false);
    process.env.MIMSMS_USERNAME = 'a'; process.env.MIMSMS_API_KEY = 'b';
    expect(mimsms.isConfigured()).toBe(false);
    configure();
    expect(mimsms.isConfigured()).toBe(true);
  });

  it.each([
    ['01712345678', '8801712345678'], ['+880 1712-345678', '8801712345678'], ['8801712345678', '8801712345678'],
    ['1712345678', null], ['01212345678', null], ['12345', null], [null, null],
  ])('writes %p as %p', (input, out) => expect(mimsms.toMsisdn(input)).toBe(out));

  it('posts one transactional message in the documented shape', async () => {
    configure();
    const fetch = jest.fn().mockResolvedValue(reply(SUCCESS));
    const res = await mimsms.send({ to: '01712345678', message: 'নমস্কার' }, { fetch });
    const [url, opts] = fetch.mock.calls[0];
    expect(url).toBe('https://api.mimsms.com/api/V2/SMS');
    expect(opts.method).toBe('POST');
    expect(opts.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(opts.body)).toEqual({
      userName: 'shop@example.com', apiKey: 'KEY123', senderName: '8809600000000', transactionType: 'T',
      mobileNumber: '8801712345678', message: 'নমস্কার',
    });
    expect(res).toEqual({ ok: true, trxnId: 'BRN1', trackingId: 'TRK1', error: null });
  });

  it.each([
    [reply({ statusCode: '401', status: 'Failed', responseResult: 'Invalid API Key' }), 'Invalid API Key'],
    [reply({ statusCode: '200', status: 'Failed', responseResult: 'Insufficient balance' }), 'Insufficient balance'],
    [reply({}, 500), 'HTTP 500'],
  ])('reports a refusal as not sent', async (answer, message) => {
    configure();
    const res = await mimsms.send({ to: '01712345678', message: 'x' }, { fetch: jest.fn().mockResolvedValue(answer) });
    expect(res.ok).toBe(false);
    expect(res.error).toContain(message);
  });

  it('reports a network failure without leaking the key', async () => {
    configure();
    const res = await mimsms.send({ to: '01712345678', message: 'x' }, { fetch: jest.fn().mockRejectedValue(new Error('getaddrinfo ENOTFOUND KEY123')) });
    expect(res.ok).toBe(false);
    expect(res.error).not.toContain('KEY123');
  });

  it('treats a number of failed recipients as not sent', async () => {
    configure();
    const body = { statusCode: '200', status: 'Success', trxnId: 'B', success_Data: [], error_Data: [{ res_Code: '206', error: 'Invalid number', failedNumbers: '8801712345678' }] };
    const res = await mimsms.send({ to: '01712345678', message: 'x' }, { fetch: jest.fn().mockResolvedValue(reply(body)) });
    expect(res).toMatchObject({ ok: false, error: 'Invalid number' });
  });
});

describe('smsRules', () => {
  it('fills the placeholders', () => {
    expect(rules.render('প্রিয় {name}, {business}-এ বাকি ৳{due}', { name: 'রহিম', business: 'আমার দোকান', due: 1500.5 }))
      .toBe('প্রিয় রহিম, আমার দোকান-এ বাকি ৳1500.50');
    expect(rules.render('{unknown} {name}', { name: 'A' })).toBe('{unknown} A');
  });
  it('counts SMS parts: 160/153 for plain text, 70/67 for Bangla', () => {
    expect(rules.segments('a'.repeat(160))).toBe(1);
    expect(rules.segments('a'.repeat(161))).toBe(2);
    expect(rules.segments('ক'.repeat(70))).toBe(1);
    expect(rules.segments('ক'.repeat(71))).toBe(2);
    expect(rules.segments('ক'.repeat(135))).toBe(3);
  });
  it('uses the default template when none is given and refuses an unusable one', () => {
    expect(rules.checkTemplate(undefined)).toBe(rules.DEFAULT_REMINDER_TEMPLATE);
    expect(() => rules.checkTemplate('   ')).toThrow(expect.objectContaining({ statusCode: 400 }));
    expect(() => rules.checkTemplate('x'.repeat(501))).toThrow(expect.objectContaining({ statusCode: 400 }));
  });
  it('knows how many messages the plan still allows', () => {
    expect(rules.quota({ limits: { sms_per_month: 50 } }, 48)).toEqual({ limit: 50, used: 48, left: 2 });
    expect(rules.quota({ limits: { sms_per_month: 0 } }, 0)).toEqual({ limit: 0, used: 0, left: 0 });
    expect(rules.quota(UNLIMITED, 7)).toEqual({ limit: null, used: 7, left: null });
  });
});

// ── Service ──────────────────────────────────────────────────────────────────
const AGEING = {
  items: [
    { customer_uuid: C1, name: 'রহিম', phone: '01712345678', total: 500, overdue: 200, oldest_due_date: '2026-11-01' },
    { customer_uuid: C2, name: 'করিম', phone: '123', total: 90, overdue: 0, oldest_due_date: null },
    { customer_uuid: C3, name: 'সালমা', phone: '01812345678', total: 70, overdue: 0, oldest_due_date: null },
  ],
};
const stubData = ({ reminded = [], used = 0 } = {}) => {
  jest.spyOn(CustomerDuesModel, 'ageingReport').mockResolvedValue(AGEING);
  jest.spyOn(SmsModel, 'businessName').mockResolvedValue('আমার দোকান');
  jest.spyOn(SmsModel, 'remindedOn').mockResolvedValue(new Set(reminded));
  jest.spyOn(SmsModel, 'usedThisMonth').mockResolvedValue(used);
  jest.spyOn(HalkhataSettingsModel, 'get').mockResolvedValue({ reminder_message: rules.DEFAULT_REMINDER_TEMPLATE });
};

describe('reminderService.preview', () => {
  it('lists who owes, with the message each would get and whether it can be sent', async () => {
    stubData({ reminded: [C3] });
    const res = await reminderService.preview(SCOPE, UNLIMITED, {});
    expect(res.configured).toBe(false);
    expect(res.template).toBe(rules.DEFAULT_REMINDER_TEMPLATE);
    expect(res.customers[0]).toMatchObject({ customer_uuid: C1, due: 500, overdue: 200, phone_ok: true, reminded_today: false });
    expect(res.customers[0].message).toContain('রহিম');
    expect(res.customers[0].message).toContain('500.00');
    expect(res.customers[0].segments).toBeGreaterThan(0);
    expect(res.customers[1].phone_ok).toBe(false);
    expect(res.customers[2].reminded_today).toBe(true);
  });
});

describe('reminderService.send', () => {
  it('refuses with 503 when the gateway is not configured and logs nothing', async () => {
    stubData();
    const reserve = jest.spyOn(SmsModel, 'reserve');
    await expect(reminderService.send(SCOPE, UNLIMITED, { customer_uuids: [C1] }, USER_A))
      .rejects.toMatchObject({ statusCode: 503 });
    expect(reserve).not.toHaveBeenCalled();
  });

  it.each([[{}], [{ customer_uuids: [] }], [{ customer_uuids: ['x'] }], [{ customer_uuids: Array(101).fill(C1) }]])(
    'refuses %# with 400', async (body) => {
      configure(); stubData();
      await expect(reminderService.send(SCOPE, UNLIMITED, body, USER_A)).rejects.toMatchObject({ statusCode: 400 });
    });

  it('sends to those it can and says why it skipped the others', async () => {
    configure(); stubData({ reminded: [C3] });
    jest.spyOn(SmsModel, 'reserve').mockImplementation(async (scope, items) => ({
      accepted: items.map((i, n) => ({ ...i, sms_uuid: `s${n}` })), rejected: [],
    }));
    const finish = jest.spyOn(SmsModel, 'finish').mockResolvedValue();
    const send = jest.spyOn(mimsms, 'send').mockResolvedValue({ ok: true, trxnId: 'T1', trackingId: 'K1', error: null });
    const res = await reminderService.send(SCOPE, UNLIMITED, { customer_uuids: [C1, C2, C3] }, USER_A);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].to).toBe('01712345678');
    expect(finish).toHaveBeenCalledWith('s0', expect.objectContaining({ ok: true }));
    expect(res).toMatchObject({ sent: 1, failed: 0, skipped: 2 });
    expect(res.results.find((r) => r.customer_uuid === C2).reason).toBe('bad_phone');
    expect(res.results.find((r) => r.customer_uuid === C3).reason).toBe('already_today');
  });

  it('reports gateway failures as failed, never as sent', async () => {
    configure(); stubData();
    jest.spyOn(SmsModel, 'reserve').mockImplementation(async (scope, items) => ({ accepted: items.map((i) => ({ ...i, sms_uuid: 's' })), rejected: [] }));
    const finish = jest.spyOn(SmsModel, 'finish').mockResolvedValue();
    jest.spyOn(mimsms, 'send').mockResolvedValue({ ok: false, error: 'Invalid API Key' });
    const res = await reminderService.send(SCOPE, UNLIMITED, { customer_uuids: [C1] }, USER_A);
    expect(res).toMatchObject({ sent: 0, failed: 1 });
    expect(res.results[0]).toMatchObject({ status: 'failed', reason: 'Invalid API Key' });
    expect(finish).toHaveBeenCalledWith('s', expect.objectContaining({ ok: false }));
  });

  it('sends nothing for a customer who owes nothing here', async () => {
    configure(); stubData();
    const reserve = jest.spyOn(SmsModel, 'reserve').mockResolvedValue({ accepted: [], rejected: [] });
    const res = await reminderService.send(SCOPE, UNLIMITED, { customer_uuids: ['99999999-9999-4999-8999-000000000000'] }, USER_A);
    expect(res).toMatchObject({ sent: 0, skipped: 1 });
    expect(res.results[0].reason).toBe('no_due');
    expect(reserve).toHaveBeenCalledWith(SCOPE, [], expect.anything());
  });
});

describe('SmsModel.reserve', () => {
  const items = [
    { recipient_uuid: C1, phone: '01712345678', message: 'a', segments: 1 },
    { recipient_uuid: C3, phone: '01812345678', message: 'b', segments: 1 },
  ];
  function db({ used = '0', reminded = [] } = {}) {
    const client = fakeClient([
      [/COUNT\(\*\)/, [{ n: used }]],
      [/SELECT DISTINCT recipient_uuid/, reminded.map((r) => ({ recipient_uuid: r }))],
      [/^INSERT INTO core\.sms_messages/, (p) => [{ sms_uuid: `id-${p[2]}` }]],
    ]);
    jest.spyOn(SafeQuery, 'transaction').mockImplementation((fn) => fn(client));
    return client;
  }
  const opts = { purpose: 'due_reminder', day: '2026-11-28', limit: null, oncePerDay: true, userId: USER_A };

  it('takes a tenant lock, then writes one pending row per message', async () => {
    const client = db();
    const res = await SmsModel.reserve(SCOPE, items, opts);
    expect(client.sqls()[0]).toMatch(/pg_advisory_xact_lock/);
    expect(client.find(/^INSERT INTO core\.sms_messages/)).toHaveLength(2);
    expect(client.find(/^INSERT/)[0].sql).toMatch(/'pending'/);
    expect(res.accepted.map((a) => a.sms_uuid)).toEqual([`id-${C1}`, `id-${C3}`]);
  });
  it('stops at the monthly limit of the plan', async () => {
    const client = db({ used: '49' });
    const res = await SmsModel.reserve(SCOPE, items, { ...opts, limit: 50 });
    expect(res.accepted).toHaveLength(1);
    expect(res.rejected).toEqual([expect.objectContaining({ recipient_uuid: C3, reason: 'quota' })]);
    expect(client.find(/^INSERT/)).toHaveLength(1);
  });
  it('does not message the same customer twice a day', async () => {
    db({ reminded: [C1] });
    const res = await SmsModel.reserve(SCOPE, items, opts);
    expect(res.rejected).toEqual([expect.objectContaining({ recipient_uuid: C1, reason: 'already_today' })]);
    expect(res.accepted).toHaveLength(1);
  });
});

describe('SmsModel.finish and log', () => {
  it('stores what the gateway said', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    await SmsModel.finish('s1', { ok: false, error: 'no balance' });
    expect(spy.mock.calls[0][1]).toEqual(['s1', 'failed', null, null, 'no balance']);
  });
  it('lists the business log with the day as text', async () => {
    const spy = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ sms_uuid: 's' }] });
    await SmsModel.list(SCOPE, {});
    expect(spy.mock.calls[0][0]).toMatch(/sent_on::text/);
    expect(spy.mock.calls[0][1].slice(0, 2)).toEqual([TENANT_A, BIZ]);
  });
});

// ── Routes and migration ─────────────────────────────────────────────────────
describe('reminder routes', () => {
  const owner = () => bearer(USER_A, 'grameen_business_tenant');
  const plan = (features, limits = {}) => ({ code: 'dokandar', subscription_amount: '499', features, limits });
  const URL = '/api/v1/finance/halkhata/reminders';

  it('needs a login and a plan with SMS', async () => {
    expect((await request(createApp()).get(URL)).status).toBe(401);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(plan(['khata']));
    const res = await request(createApp()).get(URL).set(owner());
    expect(res.status).toBe(403);
    expect(res.body.feature).toBe('sms');
  });

  it('previews, sends with the plan limit, and lists the log', async () => {
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(plan(['khata', 'sms'], { sms_per_month: 50 }));
    const preview = jest.spyOn(reminderService, 'preview').mockResolvedValue({ configured: false, customers: [] });
    const send = jest.spyOn(reminderService, 'send').mockResolvedValue({ sent: 1, failed: 0, skipped: 0, results: [] });
    jest.spyOn(SmsModel, 'list').mockResolvedValue([]);
    expect((await request(createApp()).get(URL).set(owner())).status).toBe(200);
    expect(preview.mock.calls[0][1].limits.sms_per_month).toBe(50);
    const res = await request(createApp()).post(URL).set(owner()).send({ customer_uuids: [C1], template: 'বাকি {due}' });
    expect(res.status).toBe(200);
    expect(send).toHaveBeenCalledWith(SCOPE, expect.anything(), expect.objectContaining({ customer_uuids: [C1] }), USER_A);
    expect((await request(createApp()).get(`${URL}/log`).set(owner())).status).toBe(200);
  });

  it('passes the 503 message through', async () => {
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
    stubData();
    const res = await request(createApp()).post(URL).set(owner()).send({ customer_uuids: [C1] });
    expect(res.status).toBe(503);
    expect(res.body.message).toMatch(/গেটওয়ে/);
  });
});

describe('migration 017', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'migrations', '017_sms_messages.sql'), 'utf8');
  it('is additive and idempotent', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS core\.sms_messages/);
    expect(sql).toMatch(/business_uuid UUID NOT NULL/);
    expect(sql).not.toMatch(/\bDROP\b/i);
  });
});

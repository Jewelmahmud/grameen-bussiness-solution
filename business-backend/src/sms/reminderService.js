/**
 * SMS due reminders. The amounts come from the dues ledger, the sending from MiMSMS, and a message
 * is reported as sent only when the gateway accepted it.
 */
const CustomerDuesModel = require('../models/CustomerDuesModel');
const SmsModel = require('../models/SmsModel');
const HalkhataSettingsModel = require('../models/HalkhataSettingsModel');
const SecurityUtils = require('../utils/security');
const mimsms = require('./mimsms');
const rules = require('./smsRules');
const { todayInDhaka } = require('../warranty/warrantyRules');

const MAX_PER_REQUEST = 100;
const PURPOSE = 'due_reminder';
const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const assertConfigured = () => {
  if (!mimsms.isConfigured()) {
    throw fail(503, 'এসএমএস গেটওয়ে সেটআপ করা হয়নি। সার্ভারের .env ফাইলে MiMSMS তথ্য দিন।');
  }
};

/** The typed text, else the shop's saved reminder message. */
async function templateFor(scope, typed) {
  if (typed !== undefined && typed !== null) return rules.checkTemplate(typed);
  return (await HalkhataSettingsModel.get(scope)).reminder_message;
}

/** Who owes, with the message each of them would get. */
async function customersWithMessages(scope, template) {
  const [report, business] = await Promise.all([
    CustomerDuesModel.ageingReport(scope, {}),
    SmsModel.businessName(scope),
  ]);
  return report.items.map((c) => {
    const message = rules.render(template, { name: c.name, business, due: c.total });
    return {
      customer_uuid: c.customer_uuid,
      name: c.name,
      phone: c.phone,
      due: c.total,
      overdue: c.overdue,
      oldest_due_date: c.oldest_due_date,
      message,
      segments: rules.segments(message),
      phone_ok: Boolean(mimsms.toMsisdn(c.phone)),
    };
  });
}

async function preview(scope, entitlements, { template } = {}) {
  const tpl = await templateFor(scope, template);
  const day = todayInDhaka();
  const [customers, reminded, used] = await Promise.all([
    customersWithMessages(scope, tpl),
    SmsModel.remindedOn(scope, day, PURPOSE),
    SmsModel.usedThisMonth(scope.tenantUuid, day),
  ]);
  return {
    configured: mimsms.isConfigured(),
    quota: rules.quota(entitlements, used),
    template: tpl,
    customers: customers.map((c) => ({ ...c, reminded_today: reminded.has(c.customer_uuid) })),
  };
}

/**
 * Reserve, send one by one, record each answer. Used for reminders and halkhata invitations.
 * @param items [{ recipient_uuid, phone, message, segments }]
 * @returns per-recipient results: { customer_uuid, status: 'sent'|'failed'|'skipped', reason? }
 */
async function deliver(scope, entitlements, items, { purpose, oncePerDay = false, referenceUuid = null, userId = null }) {
  const { accepted, rejected } = await SmsModel.reserve(scope, items, {
    purpose,
    day: todayInDhaka(),
    limit: rules.quota(entitlements, 0).limit,
    oncePerDay,
    userId,
    referenceUuid,
  });
  const results = rejected.map((r) => ({ customer_uuid: r.recipient_uuid, status: 'skipped', reason: r.reason }));
  for (const item of accepted) {
    // one at a time: the gateway takes a single number per transactional request
    // eslint-disable-next-line no-await-in-loop
    const answer = await mimsms.send({ to: item.phone, message: item.message });
    // eslint-disable-next-line no-await-in-loop
    await SmsModel.finish(item.sms_uuid, answer);
    results.push(answer.ok
      ? { customer_uuid: item.recipient_uuid, status: 'sent' }
      : { customer_uuid: item.recipient_uuid, status: 'failed', reason: answer.error });
  }
  return results;
}

const summarize = (results) => ({
  sent: results.filter((r) => r.status === 'sent').length,
  failed: results.filter((r) => r.status === 'failed').length,
  skipped: results.filter((r) => r.status === 'skipped').length,
  results,
});

async function send(scope, entitlements, body = {}, userId = null) {
  assertConfigured();
  const ids = Array.isArray(body.customer_uuids) ? [...new Set(body.customer_uuids)] : [];
  if (!ids.length) throw fail(400, 'অন্তত একজন গ্রাহক বেছে নিন');
  if (body.customer_uuids.length > MAX_PER_REQUEST) throw fail(400, `একবারে সর্বোচ্চ ${MAX_PER_REQUEST} জনকে পাঠানো যায়`);
  if (ids.some((id) => !SecurityUtils.isValidUUID(String(id)))) throw fail(400, 'গ্রাহক অবৈধ (customer_uuids)');
  const template = await templateFor(scope, body.template);

  const [customers, reminded] = await Promise.all([
    customersWithMessages(scope, template),
    SmsModel.remindedOn(scope, todayInDhaka(), PURPOSE),
  ]);
  const byId = new Map(customers.map((c) => [c.customer_uuid, c]));

  const skipped = [];
  const items = [];
  ids.forEach((id) => {
    const c = byId.get(id);
    const reason = (!c && 'no_due') || (!c.phone_ok && 'bad_phone') || (reminded.has(id) && 'already_today');
    if (reason) skipped.push({ customer_uuid: id, status: 'skipped', reason });
    else items.push({ recipient_uuid: id, phone: c.phone, message: c.message, segments: c.segments });
  });

  const delivered = await deliver(scope, entitlements, items, { purpose: PURPOSE, oncePerDay: true, userId });
  return summarize([...delivered, ...skipped]);
}

module.exports = { preview, send, deliver, summarize, assertConfigured };

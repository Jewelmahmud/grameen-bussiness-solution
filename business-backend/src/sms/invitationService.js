/** Halkhata invitations by SMS: the same gateway, log and plan limit as due reminders. */
const HalkhataEventModel = require('../models/HalkhataEventModel');
const HalkhataSettingsModel = require('../models/HalkhataSettingsModel');
const SmsModel = require('../models/SmsModel');
const reminderService = require('./reminderService');
const mimsms = require('./mimsms');
const rules = require('./smsRules');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** The text one invited customer gets: the event's own message, else the shop's saved one. */
const messageFor = (event, settings, business, i) => rules.render(event.message || settings.invitation_message, {
  name: i.name || '', business, due: i.current_due, date: event.event_date, venue: event.venue || '', code: i.invitation_code,
});

const contextFor = (scope) => Promise.all([HalkhataSettingsModel.get(scope), SmsModel.businessName(scope)]);

/** An event with each invitation's message, so it can also be sent from the shop's own phone. */
async function describe(scope, eventUuid) {
  const event = await HalkhataEventModel.get(scope, eventUuid);
  const [settings, business] = await contextFor(scope);
  return {
    ...event,
    sms_configured: mimsms.isConfigured(),
    invitations: event.invitations.map((i) => ({ ...i, message: messageFor(event, settings, business, i) })),
  };
}

/**
 * Without `customer_uuids`, everyone invited who has not had the text yet; with them, those
 * customers (again if asked).
 */
async function send(scope, entitlements, eventUuid, body = {}, userId = null) {
  reminderService.assertConfigured();
  const event = await HalkhataEventModel.get(scope, eventUuid);
  if (!['planned', 'active'].includes(event.status)) throw fail(400, 'শেষ বা বাতিল হওয়া হালখাতার আমন্ত্রণ পাঠানো যায় না');
  const [settings, business] = await contextFor(scope);

  const chosen = Array.isArray(body.customer_uuids) && body.customer_uuids.length ? new Set(body.customer_uuids) : null;
  const targets = event.invitations.filter((i) => i.status === 'pending' && (chosen ? chosen.has(i.user_uuid) : !i.sent_at));

  const items = [];
  const skipped = [];
  targets.forEach((i) => {
    if (!mimsms.toMsisdn(i.phone)) {
      skipped.push({ customer_uuid: i.user_uuid, status: 'skipped', reason: 'bad_phone' });
      return;
    }
    const message = messageFor(event, settings, business, i);
    items.push({ recipient_uuid: i.user_uuid, phone: i.phone, message, segments: rules.segments(message) });
  });

  const delivered = await reminderService.deliver(scope, entitlements, items, {
    purpose: 'halkhata_invitation', referenceUuid: eventUuid, userId,
  });
  await HalkhataEventModel.markSent(scope, eventUuid, delivered.filter((r) => r.status === 'sent').map((r) => r.customer_uuid));
  return reminderService.summarize([...delivered, ...skipped]);
}

module.exports = { send, describe };

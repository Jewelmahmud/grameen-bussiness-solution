/** Pure rules for the shop's text messages. */
const { limitOf } = require('../plans/entitlements');

const DEFAULT_REMINDER_TEMPLATE = 'প্রিয় {name}, {business}-এ আপনার বাকি ৳{due}। অনুগ্রহ করে পরিশোধ করুন। ধন্যবাদ।';
const MAX_TEMPLATE = 500;

const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });

/** Replace {name}, {business}, {due} (and any other given key); unknown ones stay as typed. */
function render(template, values = {}) {
  return String(template).replace(/\{(\w+)\}/g, (whole, key) => {
    if (!Object.prototype.hasOwnProperty.call(values, key)) return whole;
    const value = values[key];
    return key === 'due' ? Number(value || 0).toFixed(2) : String(value ?? '');
  });
}

/** How many SMS a text costs: plain English 160 (153 each when joined), anything else 70 (67). */
function segments(text) {
  const value = String(text || '');
  const plain = /^[\x20-\x7E\r\n]*$/.test(value);
  const [single, joined] = plain ? [160, 153] : [70, 67];
  return value.length <= single ? 1 : Math.ceil(value.length / joined);
}

function checkTemplate(template, fallback = DEFAULT_REMINDER_TEMPLATE) {
  if (template === undefined || template === null) return fallback;
  const value = String(template).trim();
  if (!value) throw bad('এসএমএস বার্তা ফাঁকা রাখা যাবে না');
  if (value.length > MAX_TEMPLATE) throw bad(`এসএমএস বার্তা ${MAX_TEMPLATE} অক্ষরের মধ্যে রাখুন`);
  return value;
}

/** What the plan still allows this month (null = no limit). */
function quota(entitlements, used) {
  const limit = limitOf(entitlements, 'sms_per_month');
  return { limit, used, left: limit === null ? null : Math.max(0, limit - used) };
}

module.exports = { DEFAULT_REMINDER_TEMPLATE, render, segments, checkTemplate, quota };

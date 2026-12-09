/**
 * What the storefront may show about Grameen Bazaar itself.
 *
 * Owner, 2026-12-08: hide the placeholder phone, email and address until the real ones are given,
 * and hide the forms that only pretended to send (contact, careers, business account, emergency
 * orders, password recovery) until each has a real backend. Fill a value or remove a path from
 * HIDDEN_PAGES to bring it back.
 */

// Real contact details. null = not given yet, so nothing is shown.
export const CONTACT = Object.freeze({
  phone: null, // e.g. '+880 17xx xxxxxx'
  email: null,
  supportEmail: null,
  privacyEmail: null,
  address: null,
});

// Pages whose only purpose was a form with no backend.
export const HIDDEN_PAGES = Object.freeze(['/contact', '/career', '/business']);

// Floating and popup features with no backend yet.
export const FEATURES = Object.freeze({
  emergencyOrders: false,
  passwordRecovery: false,
});

/** False for a hidden page and anything under it ('/career/job/7'). */
export function isPageAvailable(path) {
  const clean = String(path || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  return !HIDDEN_PAGES.some((hidden) => clean === hidden || clean.startsWith(`${hidden}/`));
}

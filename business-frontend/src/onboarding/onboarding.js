import axios from 'axios';
import { normalizePlanId } from '../config/plans';
import { rememberBusiness } from '../auth/rememberBusiness';

/**
 * Vendor onboarding helpers (docs/onboarding-design.md). The setup page posts once to
 * POST /onboarding/business, which creates tenant + business + warehouse + modules.
 */

/** Missing required fields, as Bangla messages. No tenant is needed: setup creates it. */
export function validateSetupForm(form) {
  const errors = [];
  if (!form.business_type_uuid) errors.push('বিজনেস টাইপ নির্বাচন করুন।');
  if (!String(form.business_name || '').trim()) errors.push('বাংলা বিজনেস নাম দিন।');
  if (!String(form.name || '').trim()) errors.push('ইংরেজি বিজনেস নাম দিন।');
  if (!String(form.phone || '').trim()) errors.push('মোবাইল নম্বর দিন।');
  if (!String(form.email || '').trim()) errors.push('ইমেইল দিন।');
  return errors;
}

const blank = (v) => v === undefined || v === null || String(v).trim() === '';

/** Request body for POST /onboarding/business; empty optional fields are left out. */
export function buildOnboardingPayload(form, requestedPlan) {
  const payload = {
    business_type_uuid: form.business_type_uuid,
    business_name: String(form.business_name).trim(),
    business_name_en: String(form.name).trim(),
    phone: String(form.phone).trim(),
    email: String(form.email).trim(),
    is_personal_website_enabled: Boolean(form.is_personal_website_enabled),
    is_marketplace_enabled: Boolean(form.is_marketplace_enabled),
  };
  ['address', 'postal_code', 'tin_number', 'trade_license', 'country_code'].forEach((k) => {
    if (!blank(form[k])) payload[k] = String(form[k]).trim();
  });
  [1, 2, 3, 4, 5, 6, 7].forEach((n) => {
    const v = form[`location_level_${n}_id`];
    if (!blank(v)) payload[`location_level_${n}_id`] = Number(v);
  });
  if (!blank(form.location_rank)) payload.location_rank = Number(form.location_rank);
  if (!blank(form.opening_time)) payload.opening_time = `${form.opening_time}:00`;
  if (!blank(form.closing_time)) payload.closing_time = `${form.closing_time}:00`;
  if (!blank(requestedPlan)) payload.requested_plan_code = normalizePlanId(requestedPlan);
  return payload;
}

/** Keep the ids the rest of the ERP reads from storage. */
export function rememberOnboarding(result, storage = window.localStorage) {
  storage.setItem('tenant_uuid', result.tenant_uuid);
  storage.setItem('business_uuid', result.business_uuid);
  if (result.business_type_uuid) storage.setItem('business_type_uuid', result.business_type_uuid);
  storage.setItem('hasBusiness', 'true');
}

/**
 * Where to go after login. Vendors without a tenant or without a business go to setup.
 * `businesses` is the GET /businesses result (undefined when the check could not run).
 */
export function routeAfterLogin({ isVendorOrTenant, tenantUuid, businesses }, storage = window.localStorage) {
  if (!isVendorOrTenant) return '/business/dashboard';
  if (!tenantUuid) {
    storage.setItem('hasBusiness', 'false');
    storage.removeItem('business_uuid');
    return '/business/setup';
  }
  if (Array.isArray(businesses)) {
    return rememberBusiness(businesses, storage) ? '/business/dashboard' : '/business/setup';
  }
  return '/business/dashboard';
}

const VENDOR_OR_TENANT_ROLES = ['grameen_bazaar_vendor', 'grameen_business_tenant', 'grameen_bazaar_tenant'];

export const isVendorOrTenantUser = (user) =>
  (Array.isArray(user && user.roles) ? user.roles : []).some((r) => VENDOR_OR_TENANT_ROLES.includes(r.name));

/**
 * Everything the route guards need after sign-in, worked out BEFORE the app counts the user as
 * signed in: the app leaves /login the moment that happens, so doing this afterwards (as Login
 * used to) lands a vendor on the setup page. Stores hasBusiness / business_uuid and returns the
 * path to open. A failed check never claims "no business".
 */
export async function resolveBusinessAfterLogin({ user, tenantUuid, token, apiBase }, storage = window.localStorage) {
  const isVendorOrTenant = isVendorOrTenantUser(user);
  let businesses;
  if (isVendorOrTenant && tenantUuid && token) {
    try {
      const response = await axios.get(`${apiBase}/businesses`, {
        params: { tenant_uuid: tenantUuid },
        headers: { Authorization: `Bearer ${token}` },
      });
      businesses = response.data?.data ?? response.data;
    } catch (e) {
      // the check could not run: routeAfterLogin falls back to the dashboard
    }
  }
  return routeAfterLogin({ isVendorOrTenant, tenantUuid, businesses }, storage);
}

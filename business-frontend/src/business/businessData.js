/**
 * Pure helpers for the active business (Phase 1: separate businesses and branches).
 * Active business id lives in localStorage (`business_uuid`) and is sent on every
 * ERP API request via the `X-Business-Id` header.
 */

export const BUSINESS_CHANGED_EVENT = 'grameenBusinessChanged';

const safeStorage = (storage) => {
  if (storage) return storage;
  return typeof window !== 'undefined' ? window.localStorage : null;
};

export function getStoredBusinessId(storage) {
  const store = safeStorage(storage);
  if (!store) return null;
  const raw = store.getItem('business_uuid');
  const trimmed = raw ? String(raw).trim() : '';
  return trimmed || null;
}

export function displayBusinessName(business, lang = 'bn') {
  if (!business) return '';
  if (lang === 'en') {
    return business.business_name_en || business.business_name || '';
  }
  return business.business_name || business.business_name_en || '';
}

export function displayBusinessType(business, lang = 'bn') {
  if (!business) return '';
  if (lang === 'en') {
    return business.business_type_name || business.business_type_name_bn || '';
  }
  return business.business_type_name_bn || business.business_type_name || '';
}

/**
 * Choose the active business from GET /businesses:
 * 1. `preferredId` if it matches an active business in the list
 * 2. The primary active business (`is_primary`)
 * 3. The first active business
 * 4. The first business with a `business_uuid`
 */
export function pickActiveBusiness(businesses, preferredId) {
  const list = Array.isArray(businesses) ? businesses.filter((b) => b && b.business_uuid) : [];
  if (list.length === 0) return null;
  const active = list.filter((b) => b.is_active !== false);
  const pool = active.length > 0 ? active : list;

  if (preferredId) {
    const matched = pool.find((b) => b.business_uuid === preferredId);
    if (matched) return matched;
  }
  return pool.find((b) => b.is_primary) || pool[0] || null;
}

export function persistActiveBusiness(business, storage) {
  const store = safeStorage(storage);
  if (!store) return;
  if (business && business.business_uuid) {
    store.setItem('business_uuid', business.business_uuid);
    store.setItem('hasBusiness', 'true');
    if (business.business_type_uuid) {
      store.setItem('business_type_uuid', business.business_type_uuid);
    } else {
      store.removeItem('business_type_uuid');
    }
  } else {
    store.removeItem('business_uuid');
    store.removeItem('business_type_uuid');
  }
}

export function buildBusinessHeader(storage) {
  const id = getStoredBusinessId(storage);
  return id ? { 'X-Business-Id': id } : {};
}

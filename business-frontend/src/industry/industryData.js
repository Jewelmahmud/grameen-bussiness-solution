/**
 * Pure helpers for the 3-level Phase 4 industry selector
 * (industry group -> sub-industry -> business type) and localStorage persistence.
 */

export const SELECTED_INDUSTRY_KEY = 'selectedIndustry';

const safeStorage = (storage) => {
  if (storage) return storage;
  return typeof window !== 'undefined' ? window.localStorage : null;
};

/** Active website language ('bn' default, or 'en'). */
export function getWebsiteLanguage(storage) {
  const store = safeStorage(storage);
  const raw = store ? store.getItem('preferredLanguage') : null;
  return String(raw || '').toLowerCase().startsWith('en') ? 'en' : 'bn';
}

/** Display Bangla (`nameBn`) when website language is `bn`, or English (`name`) when `en`. */
export function displayIndustryName(item, lang = 'bn') {
  if (!item) return '';
  if (lang === 'en') return item.name || item.nameBn || '';
  return item.nameBn || item.name || '';
}

export function groupsFromCatalog(catalog) {
  return Array.isArray(catalog?.groups) ? catalog.groups : [];
}

export function subIndustriesOf(catalog, groupId) {
  if (!groupId) return [];
  const group = groupsFromCatalog(catalog).find((g) => g.id === groupId);
  return Array.isArray(group?.subIndustries) ? group.subIndustries : [];
}

export function businessTypesOf(catalog, groupId, subIndustryId) {
  if (!subIndustryId) return [];
  const sub = subIndustriesOf(catalog, groupId).find((s) => s.id === subIndustryId);
  return Array.isArray(sub?.businessTypes) ? sub.businessTypes : [];
}

export function packsForSelection(catalog, groupId, subIndustryId, businessTypeUuid) {
  const sub = subIndustriesOf(catalog, groupId).find((s) => s.id === subIndustryId);
  if (!sub) return [];
  const type = (sub.businessTypes || []).find((t) => t.businessTypeUuid === businessTypeUuid);
  const defaults = Array.isArray(sub.defaultPacks) ? sub.defaultPacks : [];
  const extras = Array.isArray(type?.extraPacks) ? type.extraPacks : [];
  return [...new Set([...defaults, ...extras])];
}

export function findTypeSelection(catalog, businessTypeUuid, lang = getWebsiteLanguage()) {
  if (!businessTypeUuid) return null;
  for (const group of groupsFromCatalog(catalog)) {
    for (const sub of group.subIndustries || []) {
      const match = (sub.businessTypes || []).find((t) => t.businessTypeUuid === businessTypeUuid);
      if (match) {
        return {
          groupId: group.id,
          subIndustryId: sub.id,
          businessTypeUuid: match.businessTypeUuid,
          businessTypeName: displayIndustryName(match, lang),
          packs: [...new Set([...(sub.defaultPacks || []), ...(match.extraPacks || [])])],
        };
      }
    }
  }
  return null;
}

export function getSelectedIndustry(storage) {
  const store = safeStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(SELECTED_INDUSTRY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSelectedIndustry(selection, storage) {
  const store = safeStorage(storage);
  if (!store) return;
  if (!selection || !selection.businessTypeUuid) {
    store.removeItem(SELECTED_INDUSTRY_KEY);
    return;
  }
  store.setItem(SELECTED_INDUSTRY_KEY, JSON.stringify(selection));
}

export function clearSelectedIndustry(storage) {
  const store = safeStorage(storage);
  if (store) store.removeItem(SELECTED_INDUSTRY_KEY);
}

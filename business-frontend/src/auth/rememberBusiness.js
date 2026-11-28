/**
 * Remember which business the signed-in tenant works in, from GET /businesses.
 * ERP API calls read business_uuid from storage (product create requires it), so it must be
 * stored at login too, not only when the business is first set up on this device.
 * Picks the primary active business, else the first active one, else the first one.
 * Returns the chosen business_uuid, or null when the tenant has no business yet.
 */
export function rememberBusiness(businesses, storage = window.localStorage) {
  const list = Array.isArray(businesses) ? businesses : [];
  const active = list.filter((b) => b && b.is_active !== false);
  const chosen = active.find((b) => b.is_primary) || active[0] || list[0] || null;

  if (!chosen || !chosen.business_uuid) {
    storage.setItem('hasBusiness', 'false');
    storage.removeItem('business_uuid');
    return null;
  }

  storage.setItem('hasBusiness', 'true');
  storage.setItem('business_uuid', chosen.business_uuid);
  if (chosen.business_type_uuid) storage.setItem('business_type_uuid', chosen.business_type_uuid);
  return chosen.business_uuid;
}

export default rememberBusiness;

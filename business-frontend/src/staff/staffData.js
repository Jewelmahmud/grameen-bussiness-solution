/**
 * Pure helpers for Phase 2 frontend: local staff roles (GET/POST/PATCH/DELETE /api/v1/staff)
 * and the permission-aware UI (data.member from GET /api/v1/me/entitlements).
 */

export const STAFF_ROLES = [
  { value: 'manager', label: 'ম্যানেজার', hint: 'সব মডিউলে পড়া, লেখা ও অনুমোদন' },
  { value: 'accountant', label: 'হিসাবরক্ষক', hint: 'হিসাব ও হালখাতা লেখা ও অনুমোদন, বাকিটা শুধু দেখা' },
  { value: 'cashier', label: 'ক্যাশিয়ার', hint: 'বিক্রি, গ্রাহক ও হালখাতা' },
  { value: 'staff', label: 'স্টাফ', hint: 'স্টক এবং ক্রয়ের মাল গ্রহণ' },
];

export const roleLabel = (role) => {
  const found = STAFF_ROLES.find((r) => r.value === role);
  return found ? found.label : role;
};

export function normalizeStaff(row = {}) {
  return {
    id: row.member_uuid,
    name: row.name || '',
    phone: row.phone || '',
    email: row.email || '',
    role: row.role,
    businessId: row.business_uuid || '',
    designation: row.designation || '',
    isActive: row.status !== 'suspended',
  };
}

const clean = (v) => String(v || '').trim();

export function buildStaffPayload({ phone, role, businessId, designation, firstName, lastName, email, password }) {
  const payload = { phone: clean(phone), role };
  if (clean(businessId)) payload.business_uuid = clean(businessId);
  if (clean(designation)) payload.designation = clean(designation);
  if (clean(firstName)) payload.first_name = clean(firstName);
  if (clean(lastName)) payload.last_name = clean(lastName);
  if (clean(email)) payload.email = clean(email);
  if (password) payload.password = password;
  return payload;
}

export function buildStaffUpdate({ role, businessId, designation }) {
  return {
    role,
    business_uuid: clean(businessId) || null,
    designation: clean(designation),
  };
}

/**
 * Can the logged-in user do `action` in `module`? Owners (member = null), legacy
 * entitlements and a not-yet-loaded response are never restricted here; the server
 * still enforces every call.
 */
export function memberAllows(entitlements, module, action = 'read') {
  const member = entitlements && entitlements.member;
  if (!member) return true;
  const actions = member.permissions && member.permissions[module];
  return Array.isArray(actions) && actions.includes(action);
}

const FEATURE_PERMISSION_MODULE = {
  inventory: 'inventory',
  marketplace: 'catalog',
  pos: 'sales',
  sales: 'sales',
  purchasing: 'purchasing',
  serial_warranty: 'warranty',
  customers: 'customers',
  reports: 'reports',
  accounting: 'finance',
  hr: 'hr',
  khata: 'halkhata',
};

const itemVisible = (entitlements, feature) => {
  const features = (Array.isArray(feature) ? feature : [feature]).filter(Boolean);
  const modules = features.map((f) => FEATURE_PERMISSION_MODULE[f]).filter(Boolean);
  if (modules.length === 0) return true; // unknown feature: do not hide
  return modules.some((m) => memberAllows(entitlements, m, 'read'));
};

/** Hides menu items (and empty groups) a staff member has no read permission for. Owners: unchanged. */
export function filterMenuByMember(items, entitlements) {
  if (!entitlements || !entitlements.member) return items;
  return items
    .map((item) => (item.subItems
      ? { ...item, subItems: item.subItems.filter((s) => itemVisible(entitlements, s.feature)) }
      : item))
    .filter((item) => (item.subItems ? item.subItems.length > 0 : itemVisible(entitlements, item.feature)));
}
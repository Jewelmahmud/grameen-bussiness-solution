/**
 * Role -> permission matrix for the local staff roles (industry-platform-plan.md Phase 2).
 * The owner (GiLab grameen_business_tenant) and platform admins are never checked here.
 * Actions: read, write, approve (post, approve, reverse), receive (take goods into stock).
 */
const MEMBER_ROLES = Object.freeze(['manager', 'accountant', 'cashier', 'staff']);

const BUSINESS_MODULES = ['sales', 'catalog', 'inventory', 'purchasing', 'finance', 'halkhata', 'customers', 'reports', 'hr', 'warranty', 'logistics', 'branches'];
const ALL = ['read', 'write', 'approve', 'receive'];
const RW = ['read', 'write'];
const R = ['read'];

const MATRIX = Object.freeze({
  manager: Object.fromEntries(BUSINESS_MODULES.map((m) => [m, ALL])),
  accountant: {
    finance: ['read', 'write', 'approve'],
    halkhata: ['read', 'write', 'approve'],
    reports: R, sales: R, purchasing: R, customers: R, inventory: R, catalog: R, warranty: R, branches: R,
  },
  cashier: {
    sales: RW, customers: RW, halkhata: RW,
    inventory: R, catalog: R, warranty: R, branches: R,
  },
  staff: {
    inventory: RW,
    purchasing: ['read', 'receive'],
    catalog: R, branches: R,
  },
});

/** True when `role` may do `action` in `module`. Unknown roles and modules are denied. */
function can(role, module, action) {
  const mods = MATRIX[role];
  if (!mods) return false;
  const actions = mods[module];
  return Array.isArray(actions) && actions.includes(action);
}

/** { module: [actions] } for the UI (menu and buttons). Unknown role = {}. */
function permissionsOf(role) {
  const mods = MATRIX[role];
  if (!mods) return {};
  return Object.fromEntries(Object.entries(mods).map(([m, a]) => [m, [...a]]));
}

/** What a request does: GET reads, a /receive path receives goods, approve/post paths approve, anything else writes. */
function actionOf(module, req) {
  if (req.method === 'GET' || req.method === 'HEAD') return 'read';
  const path = String(req.path || '');
  if (module === 'purchasing' && /\/receive\/?$/.test(path)) return 'receive';
  if (/\/(approve|reject|post|cancel)\/?$/.test(path)) return 'approve';
  return 'write';
}

/** /finance carries two modules: customer dues (halkhata) and the books. */
function financeModuleOf(req) {
  return String(req.path || '').startsWith('/halkhata') ? 'halkhata' : 'finance';
}

module.exports = { MEMBER_ROLES, MATRIX, can, permissionsOf, actionOf, financeModuleOf };

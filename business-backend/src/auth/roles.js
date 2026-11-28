/**
 * Single source of truth for GiLab Auth role names and what each one may do
 * in Grameen Business. Roles say who someone is; plan entitlements (in our DB)
 * say what their tenant is allowed to use.
 */
const NAMES = Object.freeze({
  BUSINESS_TENANT: 'grameen_business_tenant',
  BAZAAR_BRANCH_ADMIN: 'grameen_bazaar_branch_admin',
  BAZAAR_VENDOR: 'grameen_bazaar_vendor',
  BAZAAR_ADMIN: 'grameen_bazaar_admin',
  BAZAAR_SUPPORT: 'grameen_bazaar_support',
  CUSTOMER: 'customer',
  ADMIN: 'admin',
  SUPER_ADMIN: 'super_admin',
});

// Older role names still present on some accounts.
const LEGACY_TENANT_ROLES = ['grameen_bazaar_tenant'];
const LEGACY_SUPPORT_ROLES = ['support_agent', 'support_supervisor', 'support_manager'];

const PLATFORM_ADMIN_ROLES = [NAMES.SUPER_ADMIN, NAMES.ADMIN, NAMES.BAZAAR_ADMIN];
const TENANT_WRITE_ROLES = [NAMES.BUSINESS_TENANT, NAMES.BAZAAR_VENDOR, ...LEGACY_TENANT_ROLES];
const SUPPORT_ROLES = [NAMES.BAZAAR_SUPPORT, ...LEGACY_SUPPORT_ROLES];

function roleNamesOf(user) {
  if (!user || !Array.isArray(user.roles)) return [];
  return user.roles
    .filter((role) => role && !(typeof role === 'object' && role.assignment && role.assignment.isActive === false))
    .flatMap((role) => (typeof role === 'string'
      ? [role]
      : [role.name, role.roleName, role.code, role.slug]))
    .filter((v) => v !== undefined && v !== null)
    .map((v) => String(v).toLowerCase());
}

function hasRole(user, names = []) {
  const wanted = names.map((n) => String(n).toLowerCase());
  return roleNamesOf(user).some((n) => wanted.includes(n));
}

const isPlatformAdmin = (user) => hasRole(user, PLATFORM_ADMIN_ROLES);
const canWriteTenant = (user) => isPlatformAdmin(user) || hasRole(user, TENANT_WRITE_ROLES);
const canReadTenant = (user) => canWriteTenant(user) || hasRole(user, SUPPORT_ROLES);
const isBusinessSubscriber = (user) => hasRole(user, [NAMES.BUSINESS_TENANT]);

module.exports = {
  NAMES,
  PLATFORM_ADMIN_ROLES,
  TENANT_WRITE_ROLES,
  SUPPORT_ROLES,
  roleNamesOf,
  hasRole,
  isPlatformAdmin,
  canWriteTenant,
  canReadTenant,
  isBusinessSubscriber,
};

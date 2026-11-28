const Roles = require('../src/auth/roles');

const u = (...names) => ({ id: 'x', roles: names.map((name) => ({ name })) });

describe('GiLab role names', () => {
  it('exposes every role the GiLab auth server issues', () => {
    expect(Roles.NAMES).toEqual({
      BUSINESS_TENANT: 'grameen_business_tenant',
      BAZAAR_BRANCH_ADMIN: 'grameen_bazaar_branch_admin',
      BAZAAR_VENDOR: 'grameen_bazaar_vendor',
      BAZAAR_ADMIN: 'grameen_bazaar_admin',
      BAZAAR_SUPPORT: 'grameen_bazaar_support',
      CUSTOMER: 'customer',
      ADMIN: 'admin',
      SUPER_ADMIN: 'super_admin',
    });
  });
});

describe('Roles.hasRole', () => {
  it('matches role objects case-insensitively', () => {
    expect(Roles.hasRole(u('Admin'), ['admin'])).toBe(true);
  });

  it('matches plain string roles (as carried in GiLab access tokens)', () => {
    expect(Roles.hasRole({ id: 'x', roles: ['customer'] }, ['customer'])).toBe(true);
  });

  it('ignores roles that GiLab marked inactive', () => {
    const user = { id: 'x', roles: [{ name: 'admin', assignment: { isActive: false } }] };
    expect(Roles.hasRole(user, ['admin'])).toBe(false);
  });

  it('is false for a missing user or roles', () => {
    expect(Roles.hasRole(null, ['admin'])).toBe(false);
    expect(Roles.hasRole({ id: 'x' }, ['admin'])).toBe(false);
  });
});

describe('Roles capabilities', () => {
  it.each([
    ['super_admin'], ['admin'], ['grameen_bazaar_admin'],
  ])('%s is a platform admin', (role) => {
    expect(Roles.isPlatformAdmin(u(role))).toBe(true);
  });

  it.each([
    ['grameen_business_tenant'], ['grameen_bazaar_vendor'],
  ])('%s can write its own tenant data', (role) => {
    expect(Roles.canWriteTenant(u(role))).toBe(true);
    expect(Roles.isPlatformAdmin(u(role))).toBe(false);
  });

  it('support can read tenant data but not write it', () => {
    expect(Roles.canReadTenant(u('grameen_bazaar_support'))).toBe(true);
    expect(Roles.canWriteTenant(u('grameen_bazaar_support'))).toBe(false);
  });

  it('a shopper (customer) can neither read nor write tenant data', () => {
    expect(Roles.canReadTenant(u('customer'))).toBe(false);
    expect(Roles.canWriteTenant(u('customer'))).toBe(false);
  });

  it('grameen_bazaar_branch_admin has no tenant rights until its meaning is decided', () => {
    expect(Roles.canReadTenant(u('grameen_bazaar_branch_admin'))).toBe(false);
  });

  it('a paying subscriber is recognised separately from a free vendor', () => {
    expect(Roles.isBusinessSubscriber(u('grameen_business_tenant', 'grameen_bazaar_vendor'))).toBe(true);
    expect(Roles.isBusinessSubscriber(u('grameen_bazaar_vendor'))).toBe(false);
  });
});

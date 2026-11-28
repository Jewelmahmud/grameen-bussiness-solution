const jwt = require('jsonwebtoken');
const authService = require('../../src/services/authService');

const TENANT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TENANT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '99999999-9999-4999-8999-999999999999';

const user = (id, roleName) => ({ id, roles: [{ name: roleName }] });

/** A token shaped like GiLab's access token, signed with the test AUTH_JWT_SECRET. */
function tokenFor(id, ...roleNames) {
  return jwt.sign(
    { sub: id, roles: roleNames, permissions: [] },
    process.env.AUTH_JWT_SECRET,
    { issuer: 'grameen-auth-server', audience: 'grameen-applications', expiresIn: 900 },
  );
}

/** Authorization header for a user with the given GiLab roles. */
const bearer = (id, ...roleNames) => ({ Authorization: `Bearer ${tokenFor(id, ...roleNames)}` });

/**
 * Make the auth server (GiLab /oauth/me) answer with the given user for
 * any bearer token. Only the external HTTP boundary is replaced.
 */
function authServerReturns(u) {
  return jest.spyOn(authService, 'getProfile').mockResolvedValue(u);
}

/** Make the auth server reject every token (as for invalid/expired tokens). */
function authServerRejects() {
  return jest.spyOn(authService, 'getProfile').mockRejectedValue(
    Object.assign(new Error('invalid token'), { statusCode: 401 }),
  );
}

module.exports = {
  TENANT_A, TENANT_B, USER_A, USER_B, ADMIN_ID,
  user, tokenFor, bearer, authServerReturns, authServerRejects,
};

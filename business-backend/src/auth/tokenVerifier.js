const jwt = require('jsonwebtoken');

const DEFAULT_ISSUER = 'grameen-auth-server';
const DEFAULT_AUDIENCE = 'grameen-applications';

/**
 * Verifies GiLab Auth access tokens locally.
 * GiLab signs access tokens with HS256 and a shared secret, with
 * iss "grameen-auth-server" and aud "grameen-applications" by default.
 */
class TokenVerifier {
  /** Options from env: AUTH_JWT_SECRET (GiLab's JWT secret), AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE. */
  static optionsFromEnv() {
    return {
      secret: process.env.AUTH_JWT_SECRET || null,
      issuer: process.env.AUTH_JWT_ISSUER || DEFAULT_ISSUER,
      audience: process.env.AUTH_JWT_AUDIENCE || DEFAULT_AUDIENCE,
    };
  }

  /**
   * @returns {{id: string, roles: {name: string}[], permissions: string[], tokenExpiresAt: number}}
   * @throws if the token is not valid
   */
  static verify(token, { secret, issuer = DEFAULT_ISSUER, audience = DEFAULT_AUDIENCE }) {
    if (!secret) throw new Error('Token secret is not configured');

    const payload = jwt.verify(token, secret, { algorithms: ['HS256'], issuer, audience });
    if (!payload.sub) throw new Error('Token has no subject');

    return {
      id: payload.sub,
      roles: (Array.isArray(payload.roles) ? payload.roles : [])
        .filter((r) => typeof r === 'string')
        .map((name) => ({ name })),
      permissions: Array.isArray(payload.permissions) ? payload.permissions : [],
      tokenExpiresAt: payload.exp * 1000,
    };
  }
}

module.exports = TokenVerifier;

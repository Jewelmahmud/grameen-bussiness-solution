const crypto = require('crypto');
const authService = require('../services/authService');
const TokenVerifier = require('../auth/tokenVerifier');
const Roles = require('../auth/roles');

const ME_CACHE_TTL_MS = 60 * 1000;
const PROFILE_CACHE_TTL_MS = 60 * 1000;

/** Tiny in-process TTL cache. */
class TtlCache {
  constructor() { this.map = new Map(); }

  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= Date.now()) {
      this.map.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key, value, ttlMs) {
    if (this.map.size > 10000) this.map.clear();
    this.map.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  clear() { this.map.clear(); }
}

const meCache = new TtlCache();
const profileCache = new TtlCache();
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

function bearerToken(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  return header.substring(7).trim() || null;
}

/**
 * Auth Middleware - simple role-based access control
 *
 * Use attachUserFromToken on the router so that requests with
 * Authorization: Bearer <token> get req.user set from a GiLab access token.
 * Then requireAuth / requireRoles can enforce access.
 */
class AuthMiddleware {
  /**
   * When Authorization: Bearer <token> is present:
   * - AUTH_JWT_SECRET set: verify the GiLab token locally (HS256, issuer, audience, expiry).
   *   No call to the auth server; an invalid token simply leaves req.user unset.
   * - Otherwise: ask GiLab GET /oauth/me, caching successful answers per token for 60 s.
   * Unverified tokens are never trusted, in any environment.
   */
  static attachUserFromToken(req, res, next) {
    const accessToken = bearerToken(req);
    if (!accessToken) return next();

    const options = TokenVerifier.optionsFromEnv();
    if (options.secret) {
      try {
        req.user = TokenVerifier.verify(accessToken, options);
      } catch (err) {
        if (process.env.NODE_ENV === 'development') {
          console.warn('[Auth] token rejected:', err.message);
        }
      }
      return next();
    }

    const key = hashToken(accessToken);
    const cached = meCache.get(key);
    if (cached) {
      req.user = cached;
      return next();
    }

    return authService
      .getProfile(accessToken, { endUserIp: req.ip })
      .then((user) => {
        if (user && user.id) {
          meCache.set(key, user, ME_CACHE_TTL_MS);
          req.user = user;
        }
        next();
      })
      .catch((err) => {
        if (process.env.NODE_ENV === 'development') {
          console.warn('[Auth] getProfile failed:', err.message || err);
        }
        next();
      });
  }

  /**
   * Adds the GiLab profile (names, phone, roles with company assignments) to req.user.
   * Access tokens carry only the user id and role names, so routes that need the
   * company assignment use this after requireAuth. Cached per user for 60 s.
   */
  static async loadProfile(req, res, next) {
    const user = req.user;
    if (!user || !user.id) {
      return res.status(401).json({ success: false, message: 'অনুমোদিত নয় - ব্যবহারকারী তথ্য পাওয়া যায়নি' });
    }

    let profile = profileCache.get(user.id);
    if (!profile) {
      try {
        profile = await authService.getProfile(bearerToken(req), { endUserIp: req.ip });
      } catch (err) {
        return res.status(502).json({ success: false, message: 'প্রোফাইল লোড করা যায়নি, পরে আবার চেষ্টা করুন' });
      }
      profileCache.set(user.id, profile, PROFILE_CACHE_TTL_MS);
    }

    req.user = { ...user, ...profile, id: user.id };
    return next();
  }

  /** Test helper: forget cached auth answers. */
  static clearCaches() {
    meCache.clear();
    profileCache.clear();
  }

  /**
   * Extract the authenticated user from the request.
   * Only req.user (set from a verified token) counts; the request body is never an identity source.
   */
  static getUserFromRequest(req) {
    if (req.user && req.user.id) {
      return req.user;
    }

    return null;
  }

  /**
   * Require that a user is present on the request.
   */
  static requireAuth(req, res, next) {
    const user = AuthMiddleware.getUserFromRequest(req);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'অনুমোদিত নয় - ব্যবহারকারী তথ্য পাওয়া যায়নি',
      });
    }

    req.user = user;
    next();
  }

  /**
   * Require that the authenticated user has at least one
   * of the allowed roles.
   *
   * Role names are matched case-insensitively against common
   * fields on each role object (name, roleName, code, slug).
   *
   * Example:
   *   router.use(AuthMiddleware.requireRoles(['admin', 'super_admin']));
   */
  static requireRoles(allowedRoles = []) {
    return (req, res, next) => {
      const user = AuthMiddleware.getUserFromRequest(req);

      if (!user) {
        return res.status(401).json({
          success: false,
          message: 'অনুমোদিত নয় - ব্যবহারকারী তথ্য পাওয়া যায়নি',
        });
      }

      if (!Roles.hasRole(user, allowedRoles)) {
        return res.status(403).json({
          success: false,
          message: 'আপনার এই রিসোর্সে প্রবেশাধিকার নেই',
        });
      }

      req.user = user;
      next();
    };
  }
}

module.exports = AuthMiddleware;


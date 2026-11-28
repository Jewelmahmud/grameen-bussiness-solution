const PUBLIC_ROUTES = require('../routes/publicRoutes');

const toRegex = (path) => new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:[A-Za-z_]+/g, '[^/]+')}/?$`);

const matchers = PUBLIC_ROUTES.map((r) => ({ method: r.method, regex: toRegex(r.path) }));

function isPublic(method, fullPath) {
  const m = method === 'HEAD' ? 'GET' : method;
  return matchers.some((r) => r.method === m && r.regex.test(fullPath));
}

/**
 * Default deny: after attachUserFromToken, every request needs a verified user
 * unless its method + path is on the public list. CORS preflights pass through.
 */
function requireAuthUnlessPublic(req, res, next) {
  if (req.method === 'OPTIONS') return next();
  if (req.user && req.user.id) return next();
  if (isPublic(req.method, `${req.baseUrl}${req.path}`.replace(/\/+$/, '') || '/')) return next();
  return res.status(401).json({ success: false, message: 'অনুমোদিত নয় - লগইন প্রয়োজন' });
}

module.exports = { requireAuthUnlessPublic, isPublic };

/**
 * Lists every route registered on an Express 4 app as { method, path }.
 * Used by the default-deny test so a new route cannot be public by accident.
 */
function mountPath(layer) {
  if (!layer.regexp || layer.regexp.fast_slash) return '';
  let src = layer.regexp.source;
  src = src.replace(/^\^/, '').replace(/\\\/\?\(\?=\\\/\|\$\)$/, '').replace(/\(\?:\(\[\^\\\/\]\+\?\)\)/g, ':param');
  return src.replace(/\\\//g, '/');
}

function walk(stack, prefix, out) {
  stack.forEach((layer) => {
    if (layer.route) {
      const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      Object.keys(layer.route.methods).forEach((method) => {
        paths.forEach((p) => out.push({ method: method.toUpperCase(), path: (prefix + p).replace(/\/+$/, '') || '/' }));
      });
    } else if (layer.name === 'router' && layer.handle && layer.handle.stack) {
      walk(layer.handle.stack, prefix + mountPath(layer), out);
    }
  });
  return out;
}

function listRoutes(app) {
  // Express 4 builds the router lazily.
  if (!app._router) app.lazyrouter();
  const seen = new Set();
  return walk(app._router.stack, '', []).filter((r) => {
    const key = `${r.method} ${r.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Path with every :param replaced by a valid UUID. */
const concretePath = (path) => path.replace(/:[A-Za-z_]+/g, '7c9e6679-7425-40de-944b-e07fc1f90ae7');

module.exports = { listRoutes, concretePath };

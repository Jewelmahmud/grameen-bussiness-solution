/**
 * The only API routes that work without a login. Everything else under /api/v1
 * answers 401 to anonymous callers (see middleware/requireAuthUnlessPublic.js).
 * tests/default-deny.test.js fails if a route is public without being listed here.
 */
const get = (path) => ({ method: 'GET', path });
const post = (path) => ({ method: 'POST', path });

module.exports = [
  get('/api/v1'),

  // Sign-in and registration (proxied to GiLab Auth)
  post('/api/v1/auth/login'),
  post('/api/v1/auth/register'),
  post('/api/v1/auth/register/customer'),
  post('/api/v1/auth/refresh'),
  post('/api/v1/auth/verify-email'),
  post('/api/v1/auth/verify-phone'),
  post('/api/v1/auth/resend-verification'),

  // Payment gateway server-to-server callback (verified with the gateway)
  post('/api/v1/payment/ipn'),
  // Browser sent back by the gateway (success is gateway-verified; fail/cancel only redirect)
  post('/api/v1/payment/return/success'),
  post('/api/v1/payment/return/fail'),
  post('/api/v1/payment/return/cancel'),

  // Reference data used by sign-up and the storefront
  get('/api/v1/locations'),
  get('/api/v1/plans'),
  get('/api/v1/industries'),
  get('/api/v1/subscription-plans'),
  get('/api/v1/subscription-plans/:planUuid'),
  get('/api/v1/business-types'),
  get('/api/v1/business-types/:businessTypeUuid'),
  get('/api/v1/business-type-categories'),
  get('/api/v1/business-type-categories/:categoryUuid'),
  get('/api/v1/business/types'),
  get('/api/v1/business/catalog'),
  get('/api/v1/master-units'),
  get('/api/v1/master-units/:unitUuid'),
  get('/api/v1/modules'),
  get('/api/v1/modules/:moduleUuid'),
  get('/api/v1/module-categories'),
  get('/api/v1/module-categories/:categoryUuid'),

  // Public business directory (public columns only)
  get('/api/v1/businesses'),
  get('/api/v1/businesses/:businessUuid'),

  // Grameen Bazaar storefront (live listings only)
  get('/api/v1/marketplace/categories'),
  get('/api/v1/marketplace/categories/:identifier'),
  get('/api/v1/marketplace/brands'),
  get('/api/v1/marketplace/brands/:identifier'),
  get('/api/v1/marketplace/products'),
  get('/api/v1/marketplace/products/:productUuid'),
  get('/api/v1/marketplace/products/:productUuid/reviews'),
  get('/api/v1/marketplace/businesses/:businessUuid/products'),
];

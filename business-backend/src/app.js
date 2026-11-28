require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const healthController = require('./controllers/healthController');
const routes = require('./routes');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const { getStorage } = require('./storage');

/**
 * Build and return the Express application (no listen).
 * Used by index.js and by tests (Supertest).
 */
function createApp() {
  const app = express();
  // Behind a reverse proxy, req.ip is the proxy unless we say how many proxies to trust.
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS);
  if (Number.isInteger(proxyHops) && proxyHops > 0) app.set('trust proxy', proxyHops);

  app.use(helmet());

  const allowedOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0)
    : ['http://localhost:3000', 'http://localhost:3001'];

  const corsMiddleware = cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedOrigins.indexOf(origin) !== -1 || (process.env.NODE_ENV !== 'production' && /^http:\/\/localhost(:\d+)?$/.test(origin))) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
  });
  // The payment gateway's server callback and the browser it sends back (a cross-site form POST,
  // Origin = gateway or "null") are not our frontend; they answer with plain text / a redirect,
  // never data, so the browser-origin check does not apply to them.
  const GATEWAY_PATHS = /^\/api\/v1\/payment\/(ipn|return\/(success|fail|cancel))$/;
  app.use(
    (req, res, next) => (GATEWAY_PATHS.test(req.path) ? next() : corsMiddleware(req, res, next)),
  );

  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  const jsonParser = express.json();
  const urlencodedParser = express.urlencoded({ extended: true });
  app.use((req, res, next) => {
    if (!METHODS_WITH_BODY.has(req.method)) {
      return next();
    }
    const len = req.headers['content-length'];
    const ct = (req.headers['content-type'] || '').toLowerCase();
    if (len === '0' && ct.includes('application/json')) {
      req.body = {};
      return next();
    }
    jsonParser(req, res, (err) => {
      if (err) return next(err);
      urlencodedParser(req, res, next);
    });
  });

  // Local storage driver only: its public folder. The storefront runs on another origin and shows these
  // images. With R2 they come from the bucket's own domain.
  const { publicRoot } = getStorage();
  if (publicRoot) {
    app.use('/uploads', express.static(publicRoot, {
      setHeaders: (res) => res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'),
    }));
  }

  app.get('/health', (req, res) => healthController.check(req, res));
  app.use('/api/v1', routes);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;

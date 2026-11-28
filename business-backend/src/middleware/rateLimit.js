/**
 * Memory-bounded fixed-window rate limiter middleware.
 * Automatically skips under NODE_ENV === 'test' unless `enforceInTest: true`
 * or `process.env.ENFORCE_RATE_LIMIT === 'true'` so unrelated test suites are never throttled.
 */

const DEFAULT_MESSAGE = 'অনেক বেশি অনুরোধ পাঠানো হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।';
const MAX_TRACKED_KEYS = 10000;

function defaultKeyGenerator(req) {
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 20,
  message = DEFAULT_MESSAGE,
  keyGenerator = defaultKeyGenerator,
  now = () => Date.now(),
  enforceInTest = false,
} = {}) {
  const hits = new Map();

  const prune = (currentMs) => {
    if (hits.size < MAX_TRACKED_KEYS) return;
    for (const [k, entry] of hits.entries()) {
      if (entry.resetAt <= currentMs) {
        hits.delete(k);
      }
    }
    while (hits.size >= MAX_TRACKED_KEYS) {
      const oldest = hits.keys().next().value;
      if (oldest === undefined) break;
      hits.delete(oldest);
    }
  };

  const middleware = (req, res, next) => {
    if (!enforceInTest && process.env.NODE_ENV === 'test' && process.env.ENFORCE_RATE_LIMIT !== 'true') {
      return next();
    }

    const currentMs = now();
    prune(currentMs);

    const key = String(keyGenerator(req) || 'unknown');
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= currentMs) {
      entry = { count: 0, resetAt: currentMs + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - currentMs) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        message,
      });
    }

    return next();
  };

  middleware.reset = () => hits.clear();
  return middleware;
}

const authLoginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'অনেকবার লগইন চেষ্টা করা হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন।',
});

const authRegisterLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'অনেকবার নিবন্ধন চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
});

const authVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'অনেকবার যাচাইকরণ চেষ্টা করা হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন।',
});

const paymentInitiateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'অনেকবার পেমেন্ট শুরু করার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
});

const paymentReturnLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
});

const dataTransferLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'অনেকবার ডাটা ইমপোর্ট বা এক্সপোর্ট অনুরোধ পাঠানো হয়েছে। কিছুক্ষণ পর চেষ্টা করুন।',
});

module.exports = {
  createRateLimiter,
  authLoginLimiter,
  authRegisterLimiter,
  authVerifyLimiter,
  paymentInitiateLimiter,
  paymentReturnLimiter,
  dataTransferLimiter,
};

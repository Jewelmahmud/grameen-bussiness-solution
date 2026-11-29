/** HTTP client for the Daraz Open Platform: signs and sends each request, classifies errors and logs the call. */
const { signRequest } = require('./signing');

const TIMEOUT_MS = 15000;
const AUTH_FAILED_CODES = new Set(['IllegalAccessToken', 'IllegalRefreshToken']);
// Daraz codes worth another try (901 is the call limit).
const RETRYABLE_CODES = new Set(['901', '6', '1000']);
const SENDABLE_TYPES = new Set(['string', 'number', 'boolean']);
// The shape of a Node or TLS error code (ENOTFOUND, CERT_HAS_EXPIRED). Nothing else of a cause is kept.
const SAFE_CAUSE_CODE = /^[A-Z0-9_]+$/;

/** A failed call. The message is the one Daraz sent, when it sent one; it never holds request parameters. */
class DarazError extends Error {
  constructor(message, {
    code = null, type = null, requestId = null, httpStatus = null, retryable = false, authFailed = false,
  } = {}) {
    super(message);
    this.name = 'DarazError';
    this.code = code;
    this.type = type;
    this.requestId = requestId;
    this.httpStatus = httpStatus;
    this.retryable = retryable;
    this.authFailed = authFailed;
  }
}

/** The parameters to sign and send: empty values are dropped, and anything without a plain text form is refused. */
function sendableParams(params) {
  const entries = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '');
  for (const [name, value] of entries) {
    if (!SENDABLE_TYPES.has(typeof value)) {
      throw new TypeError(`Daraz parameter "${name}" must be a string, number or boolean`);
    }
  }
  return Object.fromEntries(entries);
}

/** What to say about a request that got no answer. */
function failureText(cause) {
  if (cause?.name === 'TimeoutError' || cause?.name === 'AbortError') return 'Daraz request timed out';
  // fetch puts the network or TLS error in `cause`.
  const code = cause?.cause?.code;
  return typeof code === 'string' && SAFE_CAUSE_CODE.test(code)
    ? `Daraz request failed (${code})`
    : 'Daraz request failed';
}

/** The answer as an object with a result code, or null when it is anything else. */
function readBody(text) {
  try {
    const body = JSON.parse(text);
    return body?.code === undefined || body.code === null ? null : body;
  } catch {
    return null;
  }
}

/** Daraz may repeat a value it was sent; secrets must not reach an error message or the log. */
function redact(message, secrets) {
  return secrets
    .filter(Boolean)
    .reduce((text, secret) => text.split(String(secret)).join('[redacted]'), message);
}

function errorFromBody(body, httpStatus, secrets) {
  const code = String(body.code);
  if (code === '0' && httpStatus < 400) return null;

  const type = body.type || null;
  const authFailed = AUTH_FAILED_CODES.has(code);
  const retryable = !authFailed
    && (RETRYABLE_CODES.has(code) || type === 'ISP' || httpStatus === 429 || httpStatus >= 500);
  const message = body.message ? redact(String(body.message), secrets) : 'Daraz request failed';

  return new DarazError(message, {
    code, type, requestId: body.request_id || null, httpStatus, retryable, authFailed,
  });
}

function createDarazClient({ config, fetchFn = fetch, now = Date.now, logCall = async () => {} }) {
  async function send(url, options) {
    let httpStatus = null;
    try {
      const response = await fetchFn(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
      httpStatus = response.status;
      return { httpStatus, text: await response.text() };
    } catch (cause) {
      // The cause is dropped on purpose: its message can hold the request URL, which carries the access token.
      return { httpStatus, failure: failureText(cause) };
    }
  }

  async function record(entry) {
    try {
      await logCall(entry);
    } catch (error) {
      // The log must never change the outcome of a call.
      console.warn('Daraz call log failed:', error?.message);
    }
  }

  async function call({ path, method = 'GET', params = {}, accessToken = null, businessUuid = null }) {
    const startedAt = now();
    const request = sendableParams({
      ...params,
      sign: null,
      app_key: config.appKey,
      timestamp: startedAt,
      sign_method: 'sha256',
      access_token: accessToken,
    });
    request.sign = signRequest(path, request, config.appSecret);

    const base = (path.startsWith('/auth/') ? config.authApiBase : config.apiBase).replace(/\/+$/, '');
    const encoded = new URLSearchParams(request).toString();
    const { httpStatus, text, failure } = method === 'GET'
      ? await send(`${base}${path}?${encoded}`, { method })
      : await send(`${base}${path}`, {
        method,
        headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
        body: encoded,
      });

    const body = failure ? null : readBody(text);
    const error = body
      ? errorFromBody(body, httpStatus, [accessToken, config.appSecret, params.code, params.refresh_token])
      : new DarazError(failure || 'Daraz returned an unreadable response', { httpStatus, retryable: true });

    await record({
      businessUuid,
      path,
      httpStatus,
      code: body ? String(body.code) : null,
      errorType: body?.type || null,
      requestId: body?.request_id || null,
      durationMs: now() - startedAt,
      message: error ? error.message : null,
    });

    if (error) throw error;
    return body;
  }

  return { call };
}

module.exports = { createDarazClient, DarazError };

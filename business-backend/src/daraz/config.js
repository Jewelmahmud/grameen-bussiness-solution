/** Daraz settings, read from the server environment. The integration works only when `ready` is true. */
const API_BASE = 'https://api.daraz.com.bd/rest';
const AUTH_URL = 'https://api.daraz.com.bd/oauth/authorize';
const REQUIRED = ['DARAZ_APP_KEY', 'DARAZ_APP_SECRET', 'DARAZ_REDIRECT_URI', 'DARAZ_TOKEN_KEY'];
// 32 bytes in base64. Checked first, because Buffer.from silently skips characters that are not base64.
const BASE64_32_BYTES = /^[A-Za-z0-9+/]{43}=?$/;

function loadDarazConfig(env = process.env) {
  const read = (name) => String(env[name] || '').trim();
  const encodedKey = read('DARAZ_TOKEN_KEY');
  const tokenKey = BASE64_32_BYTES.test(encodedKey) ? Buffer.from(encodedKey, 'base64') : null;
  const missing = REQUIRED.filter((name) => (name === 'DARAZ_TOKEN_KEY' ? !tokenKey : !read(name)));
  const enabled = read('DARAZ_ENABLED') === 'true';
  const apiBase = read('DARAZ_API_BASE') || API_BASE;

  return {
    enabled,
    ready: enabled && missing.length === 0,
    missing,
    appKey: read('DARAZ_APP_KEY'),
    appSecret: read('DARAZ_APP_SECRET'),
    tokenKey,
    redirectUri: read('DARAZ_REDIRECT_URI'),
    apiBase,
    authApiBase: read('DARAZ_AUTH_API_BASE') || apiBase,
    authUrl: read('DARAZ_AUTH_URL') || AUTH_URL,
  };
}

module.exports = { loadDarazConfig };

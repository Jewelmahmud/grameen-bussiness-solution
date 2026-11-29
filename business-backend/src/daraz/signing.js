/** Signature of a Daraz Open Platform request. */
const crypto = require('crypto');

const isSent = (value) => value !== undefined && value !== null && value !== '';

/**
 * HMAC-SHA256 of the API path followed by every name and value, names in code unit order, in upper-case hex.
 * `sign` and empty values are left out, so a request must not send empty parameters.
 */
function signRequest(apiPath, params, appSecret) {
  const joined = Object.keys(params)
    .filter((name) => name !== 'sign' && isSent(params[name]))
    .sort()
    .map((name) => `${name}${params[name]}`)
    .join('');
  return crypto.createHmac('sha256', appSecret).update(`${apiPath}${joined}`, 'utf8').digest('hex').toUpperCase();
}

module.exports = { signRequest };

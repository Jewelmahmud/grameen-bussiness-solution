/**
 * MiMSMS gateway client (API v2, https://apidoc.mimsms.com). One transactional message per request.
 * Settings come from the backend .env only: MIMSMS_USERNAME (panel login email), MIMSMS_API_KEY,
 * MIMSMS_SENDER_NAME. MiMSMS also needs the server's IP address and domain whitelisted.
 * Optional MIMSMS_BASE_URL (default https://api.mimsms.com).
 */
const TIMEOUT_MS = 15000;

const settings = () => ({
  userName: String(process.env.MIMSMS_USERNAME || '').trim(),
  apiKey: String(process.env.MIMSMS_API_KEY || '').trim(),
  senderName: String(process.env.MIMSMS_SENDER_NAME || '').trim(),
  baseUrl: String(process.env.MIMSMS_BASE_URL || 'https://api.mimsms.com').replace(/\/+$/, ''),
});

const isConfigured = () => {
  const s = settings();
  return Boolean(s.userName && s.apiKey && s.senderName);
};

/** A Bangladeshi mobile number as the gateway wants it (8801XXXXXXXXX), or null. */
function toMsisdn(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  const match = digits.match(/^(?:880|0)(1[3-9]\d{8})$/);
  return match ? `880${match[1]}` : null;
}

const notSent = (error) => ({ ok: false, error: String(error).slice(0, 300) });

/**
 * Send one message. Never throws for a gateway problem: `ok` is true only when MiMSMS accepted it.
 * @returns {Promise<{ok:boolean, trxnId?:string|null, trackingId?:string|null, error:string|null}>}
 */
async function send({ to, message }, { fetch: doFetch = global.fetch } = {}) {
  if (!isConfigured()) return notSent('SMS gateway is not configured');
  const mobileNumber = toMsisdn(to);
  if (!mobileNumber) return notSent('invalid mobile number');
  const { userName, apiKey, senderName, baseUrl } = settings();

  try {
    const res = await doFetch(`${baseUrl}/api/V2/SMS`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ userName, apiKey, senderName, transactionType: 'T', mobileNumber, message }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return notSent(`SMS gateway answered HTTP ${res.status}`);
    const body = (await res.json()) || {};
    const accepted = String(body.statusCode) === '200' && String(body.status).toLowerCase() === 'success';
    if (!accepted) return notSent(body.responseResult || body.message || `status ${body.statusCode}`);

    const delivered = [].concat(body.success_Data || []).flat();
    const refused = [].concat(body.error_Data || []).flat().find((e) => e && e.failedNumbers);
    if (refused && !delivered.length) return notSent(refused.error || 'number refused');
    return {
      ok: true,
      trxnId: body.trxnId || null,
      trackingId: (delivered[0] && delivered[0].trackingId) || null,
      error: null,
    };
  } catch (error) {
    // never let a request detail (the key travels in the body) reach logs or the screen
    return notSent(error && error.name === 'TimeoutError' ? 'SMS gateway timed out' : 'SMS gateway could not be reached');
  }
}

module.exports = { isConfigured, toMsisdn, send };

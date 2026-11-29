/** Rules for Daraz connections: token lifetimes, refresh timing and what the vendor may see. No I/O. */
const REFRESH_WINDOW_MS = 60 * 60 * 1000;
const RECONNECT_WARNING_MS = 7 * 24 * 60 * 60 * 1000;

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const timeLeft = (date, now) => new Date(date).getTime() - now.getTime();

/** The date a lifetime in seconds ends at, or null when it is not a positive number. */
function endOf(seconds, now) {
  const lifetime = Number(seconds);
  return Number.isFinite(lifetime) && lifetime > 0 ? new Date(now.getTime() + lifetime * 1000) : null;
}

/** The tokens and expiry dates of an answer from /auth/token/create or /auth/token/refresh. */
function planTokenSet(response, now) {
  const accessToken = response?.access_token;
  const refreshToken = response?.refresh_token;
  const accessExpiresAt = endOf(response?.expires_in, now);
  if (!accessToken || !refreshToken || !accessExpiresAt) {
    throw fail(502, 'Daraz থেকে সঠিক টোকেন পাওয়া যায়নি');
  }
  // Null means the token cannot be refreshed.
  return { accessToken, refreshToken, accessExpiresAt, refreshExpiresAt: endOf(response.refresh_expires_in, now) };
}

/** A refresh never extends the refresh token: the earlier date stays, and "cannot refresh" wins. */
function mergeRefreshExpiry(oldDate, newDate) {
  if (!oldDate || !newDate) return null;
  return new Date(newDate) < new Date(oldDate) ? newDate : oldDate;
}

const canRefresh = (row, now) => Boolean(row.refresh_expires_at) && timeLeft(row.refresh_expires_at, now) > 0;

const needsRefresh = (row, now) => row.status === 'active'
  && canRefresh(row, now)
  && timeLeft(row.access_expires_at, now) <= REFRESH_WINDOW_MS;

/** The connection as the API returns it. Fields are listed one by one so a token can never slip through. */
function publicView(row, now) {
  if (!row) return { connected: false };
  // Without a refresh token the connection ends with the access token.
  const reconnectBy = row.refresh_expires_at || row.access_expires_at;
  return {
    connected: true,
    sellerId: row.seller_id,
    sellerName: row.seller_name,
    shortCode: row.short_code,
    status: row.status,
    warehouseUuid: row.warehouse_uuid,
    stockBuffer: row.stock_buffer,
    accessExpiresAt: row.access_expires_at,
    reconnectBy,
    reconnectSoon: timeLeft(reconnectBy, now) <= RECONNECT_WARNING_MS,
    lastError: row.last_error,
  };
}

/** Where the vendor signs in to Daraz. */
function authorizeUrl(config, state) {
  const query = new URLSearchParams({
    response_type: 'code',
    force_auth: 'true',
    redirect_uri: config.redirectUri,
    client_id: config.appKey,
    state,
  });
  return `${config.authUrl}?${query}`;
}

module.exports = {
  planTokenSet, mergeRefreshExpiry, needsRefresh, canRefresh, publicView, authorizeUrl,
};

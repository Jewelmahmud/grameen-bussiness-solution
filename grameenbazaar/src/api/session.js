import axios from 'axios';

const KEY = 'gb.session';

/**
 * Keeps the GiLab session (tokens + user) in storage.
 * expiresAt is an absolute timestamp in ms.
 */
export function createSessionStore(storage, now = () => Date.now()) {
  const read = () => {
    try {
      const raw = storage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  };
  const write = (value) => storage.setItem(KEY, JSON.stringify(value));

  return {
    get: read,
    /** True while the access token has more than marginMs left. */
    isFresh(marginMs = 30 * 1000) {
      const session = read();
      return Boolean(session && session.accessToken && session.expiresAt - marginMs > now());
    },
    save(tokens, user) {
      write({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: now() + (Number(tokens.expiresIn) || 0) * 1000,
        user,
      });
    },
    updateTokens(tokens) {
      const current = read() || {};
      write({
        ...current,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken || current.refreshToken,
        expiresAt: now() + (Number(tokens.expiresIn) || 0) * 1000,
      });
    },
    clear() {
      storage.removeItem(KEY);
    },
  };
}

/**
 * Axios client for the Grameen Business API that sends the GiLab access token
 * and, on a 401, refreshes it once (shared across parallel requests) and retries.
 */
export function createAuthedClient({ baseURL, store, refresh, onSignedOut = () => {}, adapter }) {
  const client = axios.create({ baseURL, timeout: 20000, ...(adapter ? { adapter } : {}) });
  let refreshing = null;

  client.interceptors.request.use((config) => {
    const session = store.get();
    if (session && session.accessToken && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${session.accessToken}`;
    }
    return config;
  });

  client.interceptors.response.use(undefined, async (error) => {
    const { config, response } = error || {};
    const session = store.get();
    if (!response || response.status !== 401 || !config || config._retried || !session || !session.refreshToken) {
      throw error;
    }

    if (!refreshing) {
      refreshing = refresh(session.refreshToken)
        .then((tokens) => {
          store.updateTokens(tokens);
          return tokens.accessToken;
        })
        .catch((refreshError) => {
          store.clear();
          onSignedOut();
          throw refreshError;
        })
        .finally(() => {
          refreshing = null;
        });
    }

    const accessToken = await refreshing;
    config._retried = true;
    config.headers.Authorization = `Bearer ${accessToken}`;
    return client.request(config);
  });

  return client;
}

import axios from 'axios';
import { createSessionStore, createAuthedClient } from '../session';

/** Minimal in-memory Storage. */
function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

const NOW = 1_800_000_000_000;

describe('session store', () => {
  it('saves tokens with an absolute expiry and reads them back', () => {
    const store = createSessionStore(memoryStorage(), () => NOW);
    store.save({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 }, { id: 'u-1' });
    expect(store.get()).toEqual({ accessToken: 'a', refreshToken: 'r', expiresAt: NOW + 900_000, user: { id: 'u-1' } });
  });

  it('keeps the user when only tokens are updated', () => {
    const store = createSessionStore(memoryStorage(), () => NOW);
    store.save({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 }, { id: 'u-1' });
    store.updateTokens({ accessToken: 'b', refreshToken: 'r', expiresIn: 900 });
    expect(store.get().accessToken).toBe('b');
    expect(store.get().user).toEqual({ id: 'u-1' });
  });

  it('clears the session', () => {
    const store = createSessionStore(memoryStorage(), () => NOW);
    store.save({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 }, { id: 'u-1' });
    store.clear();
    expect(store.get()).toBeNull();
  });

  it('says whether the access token is still valid, with a safety margin', () => {
    let t = NOW;
    const store = createSessionStore(memoryStorage(), () => t);
    expect(store.isFresh()).toBe(false);
    store.save({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 }, { id: 'u-1' });
    expect(store.isFresh()).toBe(true);
    t = NOW + 880_000; // 20 s left, inside the 30 s margin
    expect(store.isFresh()).toBe(false);
  });

  it('treats corrupt storage as signed out', () => {
    const storage = memoryStorage();
    storage.setItem('gb.session', '{not json');
    expect(createSessionStore(storage, () => NOW).get()).toBeNull();
  });
});

describe('authed API client', () => {
  /** A fake server behind axios' adapter: returns 401 for tokens in `expired`. */
  function setup({ expired = [], refreshResult = { accessToken: 'fresh', refreshToken: 'r', expiresIn: 900 }, refreshFails = false } = {}) {
    const store = createSessionStore(memoryStorage(), () => NOW);
    store.save({ accessToken: 'old', refreshToken: 'r', expiresIn: 900 }, { id: 'u-1' });
    const seen = [];
    const adapter = async (config) => {
      const auth = config.headers.Authorization || config.headers.authorization || null;
      seen.push(auth);
      const token = auth && auth.replace('Bearer ', '');
      if (token && expired.includes(token)) {
        const error = new Error('401');
        error.config = config;
        error.response = { status: 401, data: {}, config, headers: {} };
        throw error;
      }
      return { status: 200, data: { ok: true }, headers: {}, config };
    };
    const refresh = jest.fn(async () => {
      if (refreshFails) throw new Error('refresh failed');
      return refreshResult;
    });
    const onSignedOut = jest.fn();
    const client = createAuthedClient({ baseURL: 'http://api.test', store, refresh, onSignedOut, adapter });
    return { client, store, seen, refresh, onSignedOut };
  }

  it('sends the access token as a bearer header', async () => {
    const { client, seen } = setup();
    await client.get('/x');
    expect(seen).toEqual(['Bearer old']);
  });

  it('sends no Authorization header when signed out', async () => {
    const { client, store, seen } = setup();
    store.clear();
    await client.get('/x');
    expect(seen).toEqual([null]);
  });

  it('refreshes once on 401, stores the new token and retries', async () => {
    const { client, store, seen, refresh } = setup({ expired: ['old'] });
    const res = await client.get('/x');
    expect(res.data).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledWith('r');
    expect(seen).toEqual(['Bearer old', 'Bearer fresh']);
    expect(store.get().accessToken).toBe('fresh');
  });

  it('signs out when the refresh fails', async () => {
    const { client, store, onSignedOut } = setup({ expired: ['old'], refreshFails: true });
    await expect(client.get('/x')).rejects.toBeTruthy();
    expect(store.get()).toBeNull();
    expect(onSignedOut).toHaveBeenCalled();
  });

  it('does not loop when the refreshed token is also refused', async () => {
    const { client, refresh } = setup({ expired: ['old', 'fresh'] });
    await expect(client.get('/x')).rejects.toBeTruthy();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('shares one refresh between parallel requests', async () => {
    const { client, refresh } = setup({ expired: ['old'] });
    await Promise.all([client.get('/a'), client.get('/b'), client.get('/c')]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('is a real axios instance', () => {
    const { client } = setup();
    expect(typeof client.interceptors.request.use).toBe('function');
    expect(axios.isAxiosError).toBeDefined();
  });
});

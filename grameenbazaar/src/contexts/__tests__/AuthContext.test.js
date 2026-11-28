import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '../AuthContext';
import { createSessionStore } from '../../api/session';
import { GilabError } from '../../api/gilab';

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

const USER = { id: 'u-1', firstName: 'Rahima', lastName: 'Begum', phone: '01712345678', roles: [{ name: 'customer' }] };
const TOKENS = { accessToken: 'acc', refreshToken: 'ref', expiresIn: 900 };

function fakeGilab(overrides = {}) {
  return {
    login: jest.fn().mockResolvedValue({ user: USER, tokens: TOKENS }),
    register: jest.fn().mockResolvedValue({ ...USER, status: 'PENDING_VERIFICATION' }),
    verifyPhone: jest.fn().mockResolvedValue({ success: true }),
    resendPhoneCode: jest.fn().mockResolvedValue({ success: true }),
    refresh: jest.fn().mockResolvedValue({ accessToken: 'acc2', refreshToken: 'ref', expiresIn: 900 }),
    logout: jest.fn().mockResolvedValue({ success: true }),
    me: jest.fn().mockResolvedValue(USER),
    ...overrides,
  };
}

function setup({ gilab = fakeGilab(), now = () => 1_000_000, prefill } = {}) {
  const store = createSessionStore(memoryStorage(), now);
  if (prefill) prefill(store);
  const wrapper = ({ children }) => <AuthProvider gilab={gilab} store={store}>{children}</AuthProvider>;
  const hook = renderHook(() => useAuth(), { wrapper });
  return { ...hook, gilab, store };
}

describe('AuthProvider (GiLab)', () => {
  it('starts signed out when nothing is stored', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
  });

  it('logs in and keeps the session', async () => {
    const { result, gilab, store } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.login('01712345678', 'secret12'));
    expect(gilab.login).toHaveBeenCalledWith({ identifier: '01712345678', password: 'secret12' });
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user).toEqual(USER);
    expect(store.get()).toMatchObject({ accessToken: 'acc', refreshToken: 'ref', user: USER });
  });

  it('passes GiLab errors (with their code) to the caller and stays signed out', async () => {
    const gilab = fakeGilab({ login: jest.fn().mockRejectedValue(new GilabError('যাচাই করুন', { code: 'VERIFICATION_REQUIRED', status: 401 })) });
    const { result } = setup({ gilab });
    await waitFor(() => expect(result.current.loading).toBe(false));
    let caught;
    await act(async () => { caught = await result.current.login('01712345678', 'x').catch((e) => e); });
    expect(caught.code).toBe('VERIFICATION_REQUIRED');
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('restores a stored session that has not expired', async () => {
    const { result, gilab } = setup({ prefill: (s) => s.save(TOKENS, USER) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toEqual(USER);
    expect(gilab.refresh).not.toHaveBeenCalled();
  });

  it('refreshes an expired stored session on start', async () => {
    let t = 1_000_000;
    const { result, gilab, store } = setup({
      now: () => t,
      prefill: (s) => { s.save(TOKENS, USER); t += 901_000; },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(gilab.refresh).toHaveBeenCalledWith('ref');
    expect(result.current.isAuthenticated).toBe(true);
    expect(store.get().accessToken).toBe('acc2');
  });

  it('signs out when the expired session cannot be refreshed', async () => {
    let t = 1_000_000;
    const gilab = fakeGilab({ refresh: jest.fn().mockRejectedValue(new Error('expired')) });
    const { result, store } = setup({ gilab, now: () => t, prefill: (s) => { s.save(TOKENS, USER); t += 901_000; } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isAuthenticated).toBe(false);
    expect(store.get()).toBeNull();
  });

  it('registers and reports that the phone must be verified', async () => {
    const { result, gilab } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    let outcome;
    await act(async () => {
      outcome = await result.current.register({ phone: '01712345678', password: 'secret12', firstName: 'Rahima', lastName: 'Begum' });
    });
    expect(gilab.register).toHaveBeenCalled();
    expect(outcome).toEqual({ phone: '01712345678', needsVerification: true });
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('verifies the phone and then signs in with the same password', async () => {
    const { result, gilab } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.verifyPhoneAndLogin({ phone: '01712345678', code: '1234', password: 'secret12' }));
    expect(gilab.verifyPhone).toHaveBeenCalledWith({ phone: '01712345678', code: '1234' });
    expect(gilab.login).toHaveBeenCalledWith({ identifier: '01712345678', password: 'secret12' });
    expect(result.current.isAuthenticated).toBe(true);
  });

  it('resends the verification code', async () => {
    const { result, gilab } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.resendCode('01712345678'));
    expect(gilab.resendPhoneCode).toHaveBeenCalledWith('01712345678');
  });

  it('logs out locally even if GiLab cannot be reached', async () => {
    const gilab = fakeGilab({ logout: jest.fn().mockRejectedValue(new Error('offline')) });
    const { result, store } = setup({ gilab, prefill: (s) => s.save(TOKENS, USER) });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    await act(() => result.current.logout());
    expect(gilab.logout).toHaveBeenCalledWith({ accessToken: 'acc', refreshToken: 'ref' });
    expect(result.current.isAuthenticated).toBe(false);
    expect(store.get()).toBeNull();
  });

  it('gets a new access token to end the server session when the old one has expired', async () => {
    let t = 1_000_000;
    const { result, gilab, store } = setup({ now: () => t, prefill: (s) => s.save(TOKENS, USER) });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    t += 901_000;
    await act(() => result.current.logout());
    expect(gilab.refresh).toHaveBeenCalledWith('ref');
    expect(gilab.logout).toHaveBeenCalledWith({ accessToken: 'acc2', refreshToken: 'ref' });
    expect(store.get()).toBeNull();
  });

  it('becomes signed out when the API client reports a failed refresh', async () => {
    const { result } = setup({ prefill: (s) => s.save(TOKENS, USER) });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    act(() => { window.dispatchEvent(new Event('gb:signed-out')); });
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('exposes GiLab role checks', async () => {
    const { result } = setup({ prefill: (s) => s.save(TOKENS, USER) });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    expect(result.current.hasRole('customer')).toBe(true);
    expect(result.current.hasRole('admin')).toBe(false);
  });
});

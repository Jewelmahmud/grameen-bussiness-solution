import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { gilab as defaultGilab, sessionStore as defaultStore, SIGNED_OUT_EVENT } from '../api';
import { normalizeBdPhone } from '../api/gilab';

const AuthContext = createContext(null);

/**
 * Shopper sign-in through GiLab Auth (single sign-on for the Grameen ecosystem).
 * `gilab` and `store` can be replaced in tests.
 */
export const AuthProvider = ({ children, gilab = defaultGilab, store = defaultStore }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Restore the stored session; refresh it if the access token has expired.
  useEffect(() => {
    let cancelled = false;
    const restore = async () => {
      const session = store.get();
      if (!session || !session.user) {
        setLoading(false);
        return;
      }
      if (store.isFresh()) {
        setUser(session.user);
        setLoading(false);
        return;
      }
      try {
        const tokens = await gilab.refresh(session.refreshToken);
        store.updateTokens(tokens);
        if (!cancelled) setUser(session.user);
      } catch (e) {
        store.clear();
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    restore();
    return () => { cancelled = true; };
  }, [gilab, store]);

  // The API client signals when it could not refresh the session.
  useEffect(() => {
    const onSignedOut = () => setUser(null);
    window.addEventListener(SIGNED_OUT_EVENT, onSignedOut);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, onSignedOut);
  }, []);

  const login = useCallback(async (identifier, password) => {
    setError(null);
    try {
      const { user: signedIn, tokens } = await gilab.login({ identifier, password });
      store.save(tokens, signedIn);
      setUser(signedIn);
      return signedIn;
    } catch (e) {
      setError(e.message);
      throw e;
    }
  }, [gilab, store]);

  /** Creates a GiLab account. The phone must be verified before the first login. */
  const register = useCallback(async ({ phone, password, firstName, lastName, email }) => {
    setError(null);
    try {
      await gilab.register({ phone, password, firstName, lastName, email });
      return { phone: normalizeBdPhone(phone) || phone, needsVerification: true };
    } catch (e) {
      setError(e.message);
      throw e;
    }
  }, [gilab]);

  const verifyPhoneAndLogin = useCallback(async ({ phone, code, password }) => {
    setError(null);
    try {
      await gilab.verifyPhone({ phone, code });
    } catch (e) {
      setError(e.message);
      throw e;
    }
    return login(phone, password);
  }, [gilab, login]);

  const resendCode = useCallback((phone) => gilab.resendPhoneCode(phone), [gilab]);

  const logout = useCallback(async () => {
    const session = store.get();
    const fresh = store.isFresh();
    store.clear();
    setUser(null);
    if (session && session.refreshToken) {
      try {
        // Ending the session needs a valid access token, so renew an expired one first.
        const { accessToken } = fresh ? session : await gilab.refresh(session.refreshToken);
        await gilab.logout({ accessToken, refreshToken: session.refreshToken });
      } catch (e) {
        // Signed out locally; the GiLab session expires on its own.
      }
    }
  }, [gilab, store]);

  const hasRole = useCallback((role) => Boolean(user && Array.isArray(user.roles)
    && user.roles.some((r) => (typeof r === 'string' ? r : r && r.name) === role)), [user]);

  const value = useMemo(() => ({
    user,
    loading,
    error,
    login,
    register,
    verifyPhoneAndLogin,
    resendCode,
    logout,
    hasRole,
    isAuthenticated: Boolean(user),
  }), [user, loading, error, login, register, verifyPhoneAndLogin, resendCode, logout, hasRole]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

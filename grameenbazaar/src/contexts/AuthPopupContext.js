import React, { createContext, useState, useCallback, useContext, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

const AuthPopupContext = createContext(null);

export const AuthPopupProvider = ({ children }) => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const [initialTab, setInitialTab] = useState('login');
  const [redirectAfterLogin, setRedirectAfterLogin] = useState(null);
  const [recoveryOpen, setRecoveryOpen] = useState(false);

  const openAuthPopup = useCallback((tab = 'login', options = {}) => {
    setInitialTab(tab);
    setRedirectAfterLogin(options.redirectAfterLogin ?? null);
    setOpen(true);
  }, []);

  const closeAuthPopup = useCallback((options = {}) => {
    setOpen(false);
    if (!options.skipRedirect && redirectAfterLogin && !isAuthenticated) {
      navigate('/', { replace: true });
    }
    setRedirectAfterLogin(null);
  }, [redirectAfterLogin, isAuthenticated, navigate]);

  const openPasswordRecoveryPopup = useCallback(() => {
    setOpen(false);
    setRecoveryOpen(true);
  }, []);

  const closePasswordRecoveryPopup = useCallback(() => {
    setRecoveryOpen(false);
  }, []);

  // Allow non-React code (e.g. api interceptor) to open popup via custom event
  useEffect(() => {
    const handler = (e) => {
      const tab = e.detail?.tab || 'login';
      const redirect = e.detail?.redirectAfterLogin;
      openAuthPopup(tab, { redirectAfterLogin: redirect });
    };
    window.addEventListener('openAuthPopup', handler);
    return () => window.removeEventListener('openAuthPopup', handler);
  }, [openAuthPopup]);

  const value = {
    open,
    initialTab,
    redirectAfterLogin,
    openAuthPopup,
    closeAuthPopup,
    openPasswordRecoveryPopup,
    closePasswordRecoveryPopup,
    recoveryOpen,
    setRedirectAfterLogin,
  };

  return (
    <AuthPopupContext.Provider value={value}>
      {children}
    </AuthPopupContext.Provider>
  );
};

export const useAuthPopup = () => {
  const context = useContext(AuthPopupContext);
  if (!context) {
    throw new Error('useAuthPopup must be used within AuthPopupProvider');
  }
  return context;
};

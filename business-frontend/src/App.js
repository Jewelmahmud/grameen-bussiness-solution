import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation as useRouterLocation } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { BusinessProvider } from './business/BusinessContext';
import { ModuleProvider } from './contexts/ModuleContext';
import { PlanProvider } from './contexts/PlanContext';
import { CartProvider } from './contexts/CartContext';
import { LocationProvider } from './contexts/LocationContext';
import ProtectedRoute from './components/ProtectedRoute';
import { setupAxiosInterceptors } from './utils/api';

// Existing pages
import Login from './pages/auth/Login';
import Registration from './pages/auth/Registration';
import VerifyAccount from './pages/auth/VerifyAccount';
import InventoryDashboard from './pages/inventory/InventoryDashboard';
import BusinessSetupBlankPage from './pages/inventory/BusinessSetupBlankPage';
import LandingPage from './pages/landing/LandingPage';
import DownloadPage from './pages/landing/DownloadPage';

// Import styles
import theme from './styles/theme';
import { ThemeProvider } from '@mui/material/styles';
import { getPageTitle } from './utils/pageTitles';

// Component to handle login redirect
const LoginRoute = () => {
  const { isAuthenticated, isInitializing } = useAuth();
  
  if (isInitializing) {
    return (
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '100vh',
        }}
      >
        <CircularProgress />
      </Box>
    );
  }
  
  if (isAuthenticated) {
    return <Navigate to="/business/dashboard" replace />;
  }
  
  return <Login />;
};

// Component to handle registration redirect
const RegistrationRoute = () => {
  const { isAuthenticated, isInitializing } = useAuth();
  
  if (isInitializing) {
    return (
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '100vh',
        }}
      >
        <CircularProgress />
      </Box>
    );
  }
  
  if (isAuthenticated) {
    return <Navigate to="/business/dashboard" replace />;
  }
  
  return <Registration />;
};

// Component to handle home/landing redirect
const HomeRoute = () => {
  const { isAuthenticated, isInitializing } = useAuth();
  
  if (isInitializing) {
    return (
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '100vh',
        }}
      >
        <CircularProgress />
      </Box>
    );
  }
  
  if (isAuthenticated) {
    return <Navigate to="/business/dashboard" replace />;
  }
  
  return <LandingPage />;
};

// Create a separate component for the app content to use the location context
const AppContent = () => {
  const routerLocation = useRouterLocation();
  const [currentLanguage, setCurrentLanguage] = useState((typeof window !== 'undefined' && localStorage.getItem('preferredLanguage')) || 'bn');

  // Update page title on route or language change
  useEffect(() => {
    const title = getPageTitle(routerLocation.pathname, currentLanguage);
    if (title && typeof document !== 'undefined') {
      document.title = title;
    }
  }, [routerLocation.pathname, currentLanguage]);

  // Listen for language change events to update page title without reload
  useEffect(() => {
    const updateLang = () => {
      const lang = (typeof window !== 'undefined' && localStorage.getItem('preferredLanguage')) || 'bn';
      setCurrentLanguage(lang);
    };
    const storageHandler = (e) => {
      if (e.key === 'preferredLanguage') updateLang();
    };
    window.addEventListener('preferredLanguageChanged', updateLang);
    window.addEventListener('storage', storageHandler);
    return () => {
      window.removeEventListener('preferredLanguageChanged', updateLang);
      window.removeEventListener('storage', storageHandler);
    };
  }, []);

  return (
    <>
      <Routes>
        {/* Auth Routes */}
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/register" element={<RegistrationRoute />} />
        <Route path="/verify" element={<VerifyAccount />} />
        <Route path="/download" element={<DownloadPage />} />
        
        {/* Business Setup Route - Standalone without dashboard layout */}
        {/* Old setup form retired (owner decision 2026-11-20): one setup page */}
        <Route path="/business/dashboard/setup" element={<Navigate to="/business/setup" replace />} />
        <Route 
          path="/business/setup" 
          element={
            <ProtectedRoute>
              <BusinessSetupBlankPage />
            </ProtectedRoute>
          } 
        />
        
        {/* Protected Inventory Routes */}
        <Route 
          path="/business/dashboard/*" 
          element={
            <ProtectedRoute>
              <InventoryDashboard />
            </ProtectedRoute>
          } 
        />
        
        {/* Protected POS Routes - still uses InventoryDashboard but with different URL */}
        <Route 
          path="/business/pos-system/*" 
          element={
            <ProtectedRoute>
              <InventoryDashboard />
            </ProtectedRoute>
          } 
        />
        
        {/* Default route renders LandingPage for visitors or redirects to dashboard for logged in users */}
        <Route path="/" element={<HomeRoute />} />
        
        {/* Fallback route */}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </>
  );
};

// Reload the tenant's businesses whenever the signed-in user changes.
const BusinessProviderForUser = ({ children }) => {
  const { user } = useAuth();
  return <BusinessProvider key={(user && user.id) || 'signed-out'}>{children}</BusinessProvider>;
};

// Reload the tenant's plan entitlements whenever the signed-in user changes.
const PlanProviderForUser = ({ children }) => {
  const { user } = useAuth();
  return <PlanProvider key={(user && user.id) || 'signed-out'}>{children}</PlanProvider>;
};

function App() {
  // Setup axios interceptors on app mount
  useEffect(() => {
    setupAxiosInterceptors();
  }, []);

  return (
    <ThemeProvider theme={theme}>
      <AuthProvider>
        <BusinessProviderForUser>
          <PlanProviderForUser>
            <ModuleProvider>
              <CartProvider>
                <LocationProvider>
                  <Router>
                    <AppContent />
                  </Router>
                </LocationProvider>
              </CartProvider>
            </ModuleProvider>
          </PlanProviderForUser>
        </BusinessProviderForUser>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;

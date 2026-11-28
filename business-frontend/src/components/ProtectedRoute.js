import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Box, CircularProgress } from '@mui/material';

const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, loading, isInitializing, user } = useAuth();
  const location = useLocation();

  if (loading || isInitializing) {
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

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const roles = Array.isArray(user?.roles) ? user.roles : [];
  const isVendorOrTenant = roles.some(
    (r) => r.name === 'grameen_bazaar_vendor' || r.name === 'grameen_bazaar_tenant'
  );

  if (isVendorOrTenant) {
    // Setup is needed when we know there is no business, or when there is no tenant at all.
    // A vendor with a tenant whose business check just did not run is not sent to setup.
    const hasBusinessFlag = localStorage.getItem('hasBusiness');
    const needsSetup =
      hasBusinessFlag === 'false' ||
      (hasBusinessFlag !== 'true' && !localStorage.getItem('tenant_uuid'));
    const path = location.pathname;
    const isSetupPath =
      path === '/business/setup' ||
      path === '/business/dashboard/setup';

    if (needsSetup && !isSetupPath) {
      return <Navigate to="/business/setup" replace />;
    }
  }

  return children;
};

export default ProtectedRoute;

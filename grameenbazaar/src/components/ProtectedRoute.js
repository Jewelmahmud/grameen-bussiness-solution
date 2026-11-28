import React, { useEffect } from 'react';
import { useLocation, Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useAuthPopup } from '../contexts/AuthPopupContext';

// Protected route component that checks if user is authenticated
const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();
  const { openAuthPopup } = useAuthPopup();
  const location = useLocation();

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      openAuthPopup('login', { redirectAfterLogin: location.pathname });
    }
  }, [loading, isAuthenticated, openAuthPopup, location.pathname]);

  if (loading) {
    return <div>Loading...</div>;
  }

  if (!isAuthenticated) {
    return null; // Popup is open; stay on same page
  }

  return children ? children : <Outlet />;
};

// Role-based protected route
const RoleRoute = ({ roles, children }) => {
  const { user, loading, isAuthenticated } = useAuth();
  const { openAuthPopup } = useAuthPopup();
  const location = useLocation();

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      openAuthPopup('login', { redirectAfterLogin: location.pathname });
    }
  }, [loading, isAuthenticated, openAuthPopup, location.pathname]);

  if (loading) {
    return <div>Loading...</div>;
  }

  if (!isAuthenticated) {
    return null;
  }

  if (!roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return children ? children : <Outlet />;
};

export { ProtectedRoute, RoleRoute };

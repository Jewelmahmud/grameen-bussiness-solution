import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation as useRouterLocation } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { AuthPopupProvider } from './contexts/AuthPopupContext';
import { CartProvider } from './contexts/CartContext';
import { LocationProvider, useLocation } from './contexts/LocationContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import LocationSelectionPopup from './components/LocationSelectionPopup';
import EmergencyServiceButton from './components/EmergencyServiceButton';
import MusicPlayer from './components/MusicPlayer';

// Public pages
import Home from './pages/Home';
import BazarList from './pages/BazarList';
import BazarDetail from './pages/BazarDetail';
import StoreDetail from './pages/StoreDetail';
import AuthPopup from './components/AuthPopup';
import PasswordRecoveryPopup from './components/PasswordRecoveryPopup';
import Cart from './pages/Cart';
import CheckoutPage from './pages/CheckoutPage';
import Help from './pages/Help';
import Contact from './pages/Contact';
import Career from './pages/Career';
import JobDetail from './pages/JobDetail';
import About from './pages/About';
import BecomeSeller from './pages/BecomeSeller';
import MarketplacePolicy from './pages/MarketplacePolicy';
import DeliveryPolicy from './pages/DeliveryPolicy';
import ReturnPolicy from './pages/ReturnPolicy';
import PrivacyPolicy from './pages/PrivacyPolicy';
import BusinessAccount from './pages/BusinessAccount';
import SellerSignupRedirect from './pages/SellerSignupRedirect';

// Marketplace pages (data from the Grameen Business marketplace API)
import BazarPage from './pages/BazarPage';
import SearchPage from './pages/SearchPage';
import ProductPage from './pages/ProductPage';
import { BAZAR_CATEGORY } from './config/bazarCategories';

// Customer pages
import CustomerDashboard from './pages/customer/Dashboard';

// Import styles
import theme from './styles/theme';
import { ThemeProvider } from '@mui/material/styles';
import { getPageTitle } from './utils/pageTitles';
import { useAuthPopup } from './contexts/AuthPopupContext';
import { useNavigate } from 'react-router-dom';

// Opens auth popup and redirects to home (for /auth, /login, /register bookmarks)
const OpenAuthPopupAndRedirect = ({ tab = 'login' }) => {
  const { openAuthPopup } = useAuthPopup();
  const navigate = useNavigate();
  useEffect(() => {
    openAuthPopup(tab);
    navigate('/', { replace: true });
  }, [openAuthPopup, tab, navigate]);
  return null;
};

// Create a separate component for the app content to use the location context
const AppContent = () => {
  const { userLocation, updateLocation, isLoading } = useLocation();
  const [showLocationPopup, setShowLocationPopup] = useState(false);
  const routerLocation = useRouterLocation();
  const [currentLanguage, setCurrentLanguage] = useState((typeof window !== 'undefined' && localStorage.getItem('preferredLanguage')) || 'bn');

  // Check for existing location data on app mount
  useEffect(() => {
    // Wait for loading to complete before showing popup
    if (!isLoading) {
      if (!userLocation) {
        // First time user - show location popup
        setShowLocationPopup(true);
      } else {
        setShowLocationPopup(false);
      }
    }
  }, [userLocation, isLoading]);

  // Handle location selection
  const handleLocationSelected = (locationData) => {
    updateLocation(locationData);
    setShowLocationPopup(false);
  };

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
      {/* Location Selection Popup - appears on all pages */}
      <LocationSelectionPopup
        open={showLocationPopup}
        onLocationSelected={handleLocationSelected}
      />

      {/* Auth (Login/Register) popup - open from header or protected routes */}
      <AuthPopup />
      <PasswordRecoveryPopup />

      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/help" element={<Help />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/career" element={<Career />} />
        <Route path="/career/job/:jobId" element={<JobDetail />} />
        <Route path="/become-seller" element={<BecomeSeller />} />
        <Route path="/marketplace-policy" element={<MarketplacePolicy />} />
        <Route path="/delivery-policy" element={<DeliveryPolicy />} />
        <Route path="/return-policy" element={<ReturnPolicy />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/business" element={<BusinessAccount />} />
        <Route path="/seller-signup" element={<SellerSignupRedirect />} />
        <Route path="/bazars" element={<BazarList />} />
        
        {/* Bazars, search and products */}
        {Object.keys(BAZAR_CATEGORY).map((slug) => (
          <Route key={slug} path={`/${slug}`} element={<BazarPage />} />
        ))}
        <Route path="/:bazarSlug/product/:id" element={<ProductPage />} />
        <Route path="/products/:id" element={<ProductPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/bazars/:slug" element={<BazarDetail />} />
        <Route path="/stores/:slug" element={<StoreDetail />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/auth" element={<OpenAuthPopupAndRedirect tab="login" />} />
        <Route path="/login" element={<OpenAuthPopupAndRedirect tab="login" />} />
        <Route path="/register" element={<OpenAuthPopupAndRedirect tab="register" />} />

        {/* Shopper account (login required). Sellers and admins use Grameen Business. */}
        <Route
          path="/customer/dashboard/*"
          element={
            <ProtectedRoute>
              <CustomerDashboard />
            </ProtectedRoute>
          }
        />

        {/* Fallback route */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <EmergencyServiceButton />
      <MusicPlayer />
    </>
  );
};

function App() {
  return (
    <ThemeProvider theme={theme}>
      <AuthProvider>
        <CartProvider>
          <LocationProvider>
            <Router>
              <AuthPopupProvider>
                <AppContent />
              </AuthPopupProvider>
            </Router>
          </LocationProvider>
        </CartProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;

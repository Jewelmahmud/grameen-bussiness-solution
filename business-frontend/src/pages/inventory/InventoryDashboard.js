import React, { useState, useEffect } from 'react';
import { reportApi } from '../../services/ErpApiService';
import { 
  Box, 
  AppBar, 
  Toolbar, 
  Typography, 
  IconButton, 
  Grid, 
  Paper, 
  Avatar,
  Menu,
  MenuItem,
  Card,
  CardContent,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Button,
  Chip,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  Divider,
  Tabs,
  Tab,
  useMediaQuery,
  useTheme,
  SwipeableDrawer,
  Fab,
  ListItemButton
} from '@mui/material';
import { 
  Dashboard as DashboardIcon,
  Store as StoreIcon,
  Storefront as StorefrontIcon,
  Inventory as InventoryIcon,
  Settings as SettingsIcon,
  Person as PersonIcon,
  Logout as LogoutIcon,
  Add as AddIcon,
  Public as PublicIcon,
  Category as CategoryIcon,
  Language as LanguageIcon,
  TrendingUp as TrendingUpIcon,
  AttachMoney as AttachMoneyIcon,
  LocalShipping as LocalShippingIcon,
  PointOfSale as POSIcon,
  Warning as WarningIcon,
  Menu as MenuIcon,
  Close as CloseIcon,
  Warehouse as WarehouseIcon,
  Receipt as SalesIcon,
  ShoppingBag as PurchaseIcon,
  AssignmentReturn as ReturnsIcon,
  VerifiedUser as WarrantyIcon,
  Group as CustomersIcon,
  Groups as HRIcon,
  Analytics as AnalysisIcon,
  Description as ReportIcon,
  Label as BrandIcon,
  Straighten as UnitsIcon,
  CompareArrows as VariationsIcon,
  History as TransactionHistoryIcon,
  AccountBalance as HalkhataIcon,
  AccountBalance as AccountingIcon,
  Mail as MailIcon,
  KeyboardArrowDown as ArrowDownIcon,
  CardMembership as SubscriptionIcon,
  EventAvailable as BatchExpiryIcon,
  LocalOffer as PromotionsIcon
} from '@mui/icons-material';
import { styled } from '@mui/material/styles';
import { Routes, Route, Link, Navigate, useNavigate, useLocation } from 'react-router-dom';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { useAuth } from '../../contexts/AuthContext';
import { useModules } from '../../contexts/ModuleContext';
import ModuleProtectedRoute from '../../components/ModuleProtectedRoute';
import ProductsPage from './ProductsPage';
import CategoriesPage from './CategoriesPage';
import BrandsPage from './BrandsPage';
import UnitsPage from './UnitsPage';
import VariationsPage from './VariationsPage';
import ContactsPage from './ContactsPage';
import SalesListPage from './SalesListPage';
import ReturnsPage from './ReturnsPage';
import AccountingPage from './AccountingPage';
import ExpensesPage from '../../finance/ExpensesPage';
import ReportPage from './ReportPage';
import StockPage from './StockPage';
import PurchasePage from './PurchasePage';
import AnalysisPage from './AnalysisPage';
import HalkhataPage from '../HalkhataPage';
import HalkhataInvitationPage from '../HalkhataInvitationPage';
import HalkhataSettingsPage from '../HalkhataSettingsPage';
import ProfileSettingsPage from './ProfileSettingsPage';
import GeneralSettingsPage from './GeneralSettingsPage';
import BusinessSettingsPage from './BusinessSettingsPage';
import SubscriptionSettingsPage from './SubscriptionSettingsPage';
import {
  SalesPage,
  WarrantyPage,
  HRPage,
  PayrollPage,
  TransactionHistory,
  AnalyticsPage,
  POSConfiguration,
  BatchExpiryPage,
  PromotionsPage,
  RestaurantPage,
  DistributionPage,
  JewelleryPage,
  AppointmentsRecurringPage,
  OnlineChannelPage,
  PackSuspense,
} from '../../packs/lazyPackScreens';
import { usePlan } from '../../contexts/PlanContext';
import { filterMenuByIndustry, filterMenuByStatus, markMenuByPlan } from '../../config/planFeatures';
import PlanLoadError from '../../plan/PlanLoadError';
import { getWebsiteLanguage } from '../../industry/industryData';
import StaffPage from '../../staff/StaffPage';
import MoreFeaturesPage from '../../business/MoreFeaturesPage';
import { businessFeaturesApi } from '../../services/ErpApiService';
import ApprovalsPage from '../../approvals/ApprovalsPage';
import MarketplaceListingsPage from '../../marketplace/MarketplaceListingsPage';
import DarazPage from '../../daraz/DarazPage';
import DarazCallbackPage from '../../daraz/DarazCallbackPage';
import { filterMenuByMember } from '../../staff/staffData';
import LockIcon from '@mui/icons-material/Lock';
import PlanGate from '../../plan/PlanGate';
import UpgradePage from '../../plan/UpgradePage';
import UnlockMoreCard from '../../plan/UnlockMoreCard';
import UpcomingPacksCard from '../../plan/UpcomingPacksCard';
import BillingStatusBanner from '../../plan/BillingStatusBanner';
import PaymentResultPage from '../../payment/PaymentResultPage';
import BusinessSwitcher from '../../business/BusinessSwitcher';
import NotificationBell from '../../notifications/NotificationBell';
import HeaderSearch from '../../notifications/HeaderSearch';
import { canSearch } from '../../notifications/searchData';
import OwnerSummaryPage from '../../business/OwnerSummaryPage';
import { useOptionalBusiness } from '../../business/BusinessContext';

/** Lock badge after a menu label whose module the plan does not include. */
const LockMark = ({ locked }) => (locked ? <LockIcon aria-label="লক করা" sx={{ fontSize: 14, ml: 0.5, opacity: 0.8 }} /> : null);
const lockedSx = (locked) => (locked ? { opacity: 0.65 } : {});

const AppBarStyled = styled(AppBar)(({ theme }) => ({
  background: 'linear-gradient(45deg, #4e279d 30%, #1275cb 90%)',
  position: 'fixed',
  zIndex: theme.zIndex.drawer + 1,
}));

const InventoryDashboard = () => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const { isModuleEnabled } = useModules();
  const {
    entitlements, status: planStatus, refresh: refreshPlan, industryAllows,
  } = usePlan();
  const businessCtx = useOptionalBusiness();
  const activeBusinessId = businessCtx?.activeBusinessId || null;
  const [anchorEl, setAnchorEl] = useState(null);
  const [languageMenuAnchor, setLanguageMenuAnchor] = useState(null);
  const [transactionsMenuAnchor, setTransactionsMenuAnchor] = useState(null);
  const [transactionsMenuTimeout, setTransactionsMenuTimeout] = useState(null);
  const [currentTab, setCurrentTab] = useState(0);
  const [language, setLanguage] = useState(() => getWebsiteLanguage());
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncLang = () => setLanguage(getWebsiteLanguage());
    const onStorage = (e) => { if (!e.key || e.key === 'preferredLanguage') syncLang(); };
    window.addEventListener('preferredLanguageChanged', syncLang);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('preferredLanguageChanged', syncLang);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const navigate = useNavigate();
  const location = useLocation();
  const { logout, user } = useAuth();


  const handleProfileMenuOpen = (event) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleLanguageMenuOpen = (event) => {
    setLanguageMenuAnchor(event.currentTarget);
  };

  const handleLanguageMenuClose = () => {
    setLanguageMenuAnchor(null);
  };

  const handleLanguageChange = (newLanguage) => {
    setLanguage(newLanguage);
    try {
      localStorage.setItem('preferredLanguage', newLanguage);
    } catch {
      /* storage unavailable */
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('preferredLanguageChanged'));
    }
    handleLanguageMenuClose();
  };

  const handleTransactionsMenuOpen = (event) => {
    // Clear any existing timeout
    if (transactionsMenuTimeout) {
      clearTimeout(transactionsMenuTimeout);
      setTransactionsMenuTimeout(null);
    }
    setTransactionsMenuAnchor(event.currentTarget);
  };

  const handleTransactionsMenuClose = () => {
    // Add a small delay before closing to allow moving to the menu
    const timeout = setTimeout(() => {
      setTransactionsMenuAnchor(null);
    }, 100);
    setTransactionsMenuTimeout(timeout);
  };

  const handleTransactionsMenuEnter = () => {
    // Cancel close timeout when mouse enters menu
    if (transactionsMenuTimeout) {
      clearTimeout(transactionsMenuTimeout);
      setTransactionsMenuTimeout(null);
    }
  };

  const handleLogout = async () => {
    handleMenuClose();
    try {
      await logout();
      navigate('/login');
    } catch (error) {
      console.error('Logout error:', error);
      // Navigate to login anyway even if logout API call fails
      navigate('/login');
    }
  };

  const handleTabChange = (event, newValue) => {
    setCurrentTab(newValue);
    if (menuItems[newValue]?.path) {
      navigate(menuItems[newValue].path);
    }
  };

  const handleMobileDrawerToggle = () => {
    setMobileDrawerOpen(!mobileDrawerOpen);
  };

  const handleMobileDrawerClose = () => {
    setMobileDrawerOpen(false);
  };

  const handleMobileNavigation = (path) => {
    navigate(path);
    setMobileDrawerOpen(false);
  };


  const handleAddProduct = () => {
    // Navigate to products page
    navigate('/business/dashboard/products');
  };


  // Translations
  const translations = {
    bn: {
      title: 'ইনভেন্টরি ড্যাশবোর্ড',
      dashboard: 'ড্যাশবোর্ড',
      products: 'পণ্যসমূহ',
      posIntegration: 'POS ইন্টিগ্রেশন',
      analytics: 'বিশ্লেষণ',
      settings: 'সেটিংস',
      profile: 'প্রোফাইল',
      logout: 'লগআউট',
      addProducts: 'পণ্য যোগ করুন',
      viewProducts: 'পণ্য দেখুন',
      viewAnalytics: 'বিশ্লেষণ দেখুন',
      language: 'ভাষা',
      bangla: 'বাংলা',
      english: 'English',
      stock: 'স্টক',
      batchExpiry: 'ব্যাচ ও মেয়াদ',
      sales: 'বিক্রয়',
      purchase: 'ক্রয়',
      returns: 'ফেরত',
      warranty: 'ওয়ারেন্টি',
      promotions: 'প্রোমোশন ও লয়ালটি',
      customers: 'পরিচিতি',
      contacts: 'পরিচিতি',
      analysis: 'বিশ্লেষণ',
      report: 'রিপোর্ট',
      posSystem: 'POS সিস্টেম',
      halkhata: 'হালখাতা',
      accounting: 'হিসাবনিকাশ',
      expenses: 'খরচ ও ক্যাশ বুক',
      hr: 'মানব সম্পদ',
      payroll: 'বেতন'
    },
    en: {
      title: 'Inventory Dashboard',
      dashboard: 'Dashboard',
      products: 'Products',
      posIntegration: 'POS Integration',
      analytics: 'Analytics',
      settings: 'Settings',
      profile: 'Profile',
      logout: 'Logout',
      addProducts: 'Add Products',
      viewProducts: 'View Products',
      viewAnalytics: 'View Analytics',
      language: 'Language',
      bangla: 'বাংলা',
      english: 'English',
      stock: 'Stock',
      batchExpiry: 'Batch & Expiry',
      sales: 'Sales',
      purchase: 'Purchase',
      returns: 'Returns',
      warranty: 'Warranty',
      promotions: 'Promotions & Loyalty',
      customers: 'Contacts',
      contacts: 'Contacts',
      analysis: 'Analysis',
      report: 'Report',
      posSystem: 'POS System',
      halkhata: 'Ledger',
      accounting: 'Accounting',
      expenses: 'Expenses & Cash Book',
      hr: 'Human Resources',
      payroll: 'Payroll'
    }
  };

  const t = translations[language];

  // Build menu items dynamically based on enabled modules
  const getMenuItems = () => {
    const items = [
      { text: t.dashboard, icon: <DashboardIcon />, path: '/business/dashboard', moduleId: null }
    ];

    // Inventory (always enabled - core module)
    if (isModuleEnabled('inventory')) {
      items.push(
        { text: t.products, icon: <InventoryIcon />, path: '/business/dashboard/products', moduleId: 'inventory', feature: ['inventory', 'marketplace'] },
        { text: 'Grameen Bazaar তালিকা', icon: <StorefrontIcon />, path: '/business/dashboard/marketplace', moduleId: 'inventory', feature: 'marketplace' },
        { text: t.stock, icon: <WarehouseIcon />, path: '/business/dashboard/stock', moduleId: 'inventory', feature: 'inventory' },
        { text: t.batchExpiry, icon: <BatchExpiryIcon />, path: '/business/dashboard/batch-expiry', moduleId: 'inventory', feature: 'batch_expiry' }
      );
    }

    // Daraz, listed only where the integration is switched on
    if (process.env.REACT_APP_DARAZ_ENABLED === 'true') {
      items.push(
        { text: 'Daraz বিক্রয়', icon: <StorefrontIcon />, path: '/business/dashboard/daraz', moduleId: null, feature: 'daraz' }
      );
    }

    // Sales module
    if (isModuleEnabled('sales')) {
      items.push(
        { text: t.posSystem, icon: <POSIcon />, path: '/business/pos-system/sales', moduleId: 'sales', feature: 'pos' }
      );
    }

    // Transactions menu (Purchase, Sales, Returns grouped together)
    const transactionsSubItems = [];
    
    // Always show Sales if sales module is enabled
    if (isModuleEnabled('sales')) {
      transactionsSubItems.push(
        { text: t.sales, icon: <SalesIcon />, path: '/business/dashboard/sales', moduleId: 'sales', feature: 'sales' }
      );
    }
    
    // Always show Purchase if purchase module is enabled
    if (isModuleEnabled('purchase')) {
      transactionsSubItems.push(
        { text: t.purchase, icon: <PurchaseIcon />, path: '/business/dashboard/purchase', moduleId: 'purchase', feature: 'purchasing' }
      );
    }
    
    // Always show Returns if sales module is enabled (returns is part of sales)
    if (isModuleEnabled('sales')) {
      transactionsSubItems.push(
        { text: t.returns, icon: <ReturnsIcon />, path: '/business/dashboard/returns', moduleId: 'sales', feature: 'sales' }
      );
    }

    // Show transactions menu if we have at least one sub-item
    if (transactionsSubItems.length > 0) {
      items.push({
        text: language === 'bn' ? 'লেনদেন' : 'Transactions',
        icon: <SalesIcon />,
        path: null, // No direct path, only sub-menu
        moduleId: null,
        hasSubMenu: true,
        subItems: transactionsSubItems
      });
    }

    // Warranty & Promotions (sales module packs)
    if (isModuleEnabled('sales')) {
      items.push(
        { text: t.warranty, icon: <WarrantyIcon />, path: '/business/dashboard/warranty', moduleId: 'sales', feature: 'serial_warranty' },
        { text: t.promotions, icon: <PromotionsIcon />, path: '/business/dashboard/promotions', moduleId: 'sales', feature: 'promotions' },
        { text: 'রেস্তোরাঁ ও কিচেন', icon: <StorefrontIcon />, path: '/business/dashboard/restaurant', moduleId: 'sales', feature: 'restaurant' },
        { text: 'ডিস্ট্রিবিউশন ও ডিলার', icon: <StorefrontIcon />, path: '/business/dashboard/distribution', moduleId: 'sales', feature: 'distribution' },
        { text: 'স্বর্ণ ও অলংকার', icon: <StorefrontIcon />, path: '/business/dashboard/jewellery', moduleId: 'sales', feature: 'precious_metals' },
        { text: 'অ্যাপয়েন্টমেন্ট ও বিলিং', icon: <StorefrontIcon />, path: '/business/dashboard/appointments', moduleId: 'sales', feature: ['appointments', 'recurring_billing'] },
        { text: 'অনলাইন ও এফ-কমার্স', icon: <StorefrontIcon />, path: '/business/dashboard/online-channel', moduleId: 'sales', feature: 'courier' }
      );
    }

    // CRM module
    if (isModuleEnabled('crm')) {
      items.push(
        { text: t.contacts || t.customers, icon: <CustomersIcon />, path: '/business/dashboard/contacts', moduleId: 'crm', feature: 'customers' }
      );
    } else if (isModuleEnabled('inventory')) {
      // Show contacts as part of inventory if CRM not enabled
      items.push(
        { text: t.contacts || t.customers, icon: <CustomersIcon />, path: '/business/dashboard/contacts', moduleId: 'inventory', feature: 'customers' }
      );
    }

    // Reports module
    if (isModuleEnabled('reports')) {
      items.push(
        { text: t.analysis, icon: <AnalysisIcon />, path: '/business/dashboard/analysis', moduleId: 'reports', feature: 'reports' },
        { text: t.report, icon: <ReportIcon />, path: '/business/dashboard/report', moduleId: 'reports', feature: 'reports' }
      );
    }

    // Accounting module
    if (isModuleEnabled('accounting')) {
      items.push(
        { text: t.accounting, icon: <AccountingIcon />, path: '/business/dashboard/accounting', moduleId: 'accounting', feature: 'accounting' },
        { text: t.expenses, icon: <AccountingIcon />, path: '/business/dashboard/expenses', moduleId: 'accounting', feature: 'accounting' }
      );
    }

    // HR module
    if (isModuleEnabled('hr')) {
      items.push(
        { text: t.hr, icon: <HRIcon />, path: '/business/dashboard/hr', moduleId: 'hr', feature: 'hr' }
      );
    }

    // Halkhata module
    if (isModuleEnabled('halkhata')) {
      items.push(
        { text: t.halkhata, icon: <HalkhataIcon />, path: '/business/dashboard/halkhata', moduleId: 'halkhata', feature: 'khata' }
      );
    }

    // Settings (always available)
    items.push(
      { text: t.settings, icon: <SettingsIcon />, path: '/business/dashboard/settings', moduleId: null }
    );

    return items;
  };

  // Core items only until the permissions are known; then hide items outside the business's industry
  // packs, mark tier-locked items and apply staff permissions.
  const menuItems = filterMenuByMember(
    markMenuByPlan(filterMenuByIndustry(filterMenuByStatus(getMenuItems(), planStatus), entitlements), entitlements),
    entitlements,
  );
  const safeTab = currentTab >= 0 && currentTab < menuItems.length ? currentTab : false;

  // Set current tab based on current path
  React.useEffect(() => {
    const pathname = location.pathname.replace(/\/$/, ''); // Remove trailing slash
    let matchedIndex = -1;
    
    // If pathname is products page or any products sub-page, set Products menu as active
    if (pathname === '/business/dashboard/products' || pathname.startsWith('/business/dashboard/products/')) {
      const productsIndex = menuItems.findIndex(item => item.path === '/business/dashboard/products');
      if (productsIndex !== -1) {
        setCurrentTab(productsIndex);
        return;
      }
    }
    
    // If pathname is POS system page or any POS sub-page, set POS menu as active
    if (pathname.startsWith('/business/pos-system')) {
      const posIndex = menuItems.findIndex(item => item.path === '/business/pos-system/sales');
      if (posIndex !== -1) {
        setCurrentTab(posIndex);
        return;
      }
    }
    
    // If pathname is settings page or any settings sub-page, set Settings menu as active
    if (pathname.startsWith('/business/dashboard/settings')) {
      const settingsIndex = menuItems.findIndex(item => item.path === '/business/dashboard/settings');
      if (settingsIndex !== -1) {
        setCurrentTab(settingsIndex);
        return;
      }
    }

    // Check transactions sub-menu items (Purchase, Sales, Returns)
    const transactionsItem = menuItems.find(item => item.hasSubMenu && item.subItems);
    if (transactionsItem) {
      const matchingSubItem = transactionsItem.subItems.find(subItem => {
        const normalizedSubPath = subItem.path.replace(/\/$/, '');
        return pathname === normalizedSubPath || pathname.startsWith(normalizedSubPath + '/');
      });
      if (matchingSubItem) {
        const transactionsIndex = menuItems.findIndex(item => item.hasSubMenu && item.subItems);
        if (transactionsIndex !== -1) {
          setCurrentTab(transactionsIndex);
          return;
        }
      }
    }
    
    // Check all menu items, prioritizing more specific (longer) paths
    // Sort by path length descending to check specific routes first
    const sortedItems = menuItems
      .map((item, index) => ({ item, index }))
      .sort((a, b) => {
        const pathA = a.item.path || '';
        const pathB = b.item.path || '';
        return pathB.length - pathA.length;
      });
    
    for (const { item, index } of sortedItems) {
      // Skip items without a path (like dropdown menus)
      if (!item.path) {
        continue;
      }
      
      const normalizedItemPath = item.path.replace(/\/$/, '');
      
      // Exact match
      if (pathname === normalizedItemPath) {
        matchedIndex = index;
        break;
      }
      
      // For dashboard, only match exactly (not sub-paths)
      if (normalizedItemPath === '/business/dashboard') {
        if (pathname === '/business/dashboard') {
          matchedIndex = index;
          break;
        }
        continue; // Skip dashboard for sub-paths
      }
      
      // Skip products for sub-paths (already handled above)
      if (normalizedItemPath === '/business/dashboard/products') {
        continue;
      }
      
      // Skip POS for sub-paths (already handled above)
      if (normalizedItemPath === '/business/pos-system/sales') {
        continue;
      }
      
      // Skip settings for sub-paths (already handled above)
      if (normalizedItemPath === '/business/dashboard/settings') {
        continue;
      }
      
      // For other paths, check if pathname starts with menu item path followed by /
      if (pathname.startsWith(normalizedItemPath + '/')) {
        matchedIndex = index;
        break;
      }
    }
    
    if (matchedIndex !== -1) {
      setCurrentTab(matchedIndex);
    }
  }, [location.pathname, menuItems]);

  // Check if we're on a POS page
  const isPOSPage = location.pathname.startsWith('/business/pos-system');
  
  // Check if we're on a Halkhata page
  const isHalkhataPage = location.pathname.startsWith('/business/dashboard/halkhata');
  
  // Check if we're on a Settings page
  const isSettingsPage = location.pathname.startsWith('/business/dashboard/settings');
  
  // Check if we're on an HR page
  const isHRPage = location.pathname.startsWith('/business/dashboard/hr') || 
                    location.pathname.startsWith('/business/dashboard/payroll') ||
                    location.pathname.startsWith('/business/dashboard/employees');

  // POS sidebar menu items
  const posSidebarItems = [
    { text: 'নতুন বিক্রয়', icon: <SalesIcon />, path: '/business/pos-system/sales' },
    { text: 'লেনদেনের ইতিহাস', icon: <TransactionHistoryIcon />, path: '/business/pos-system/transaction-history' },
    { text: 'বিশ্লেষণ', icon: <AnalysisIcon />, path: '/business/pos-system/analytics' },
    { text: 'কনফিগারেশন', icon: <SettingsIcon />, path: '/business/pos-system/configuration' },
    { text: 'সেটিংস', icon: <SettingsIcon />, path: '/business/pos-system/settings' },
  ];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
      <AppBarStyled>
        <Toolbar>
          {/* Mobile Menu Button */}
          {isMobile && (
            <IconButton
              color="inherit"
              edge="start"
              onClick={handleMobileDrawerToggle}
              sx={{ mr: 2 }}
            >
              <MenuIcon />
            </IconButton>
          )}
          
          <Typography
            component="h1"
            variant="h6"
            color="inherit"
            noWrap
            sx={{ flexGrow: 1 }}
          >
            {t.title}
          </Typography>
          
          {/* Search (desktop; phones have it in the drawer) */}
          {canSearch(entitlements) && (
            <Box sx={{ display: { xs: 'none', md: 'block' }, mr: 1.5 }}>
              <HeaderSearch key={activeBusinessId || 'default'} onDark sx={{ width: 260 }} />
            </Box>
          )}

          {/* Active Business Switcher (desktop/tablet) */}
          <Box sx={{ display: { xs: 'none', sm: 'flex' }, alignItems: 'center', mr: 1.5 }}>
            <BusinessSwitcher
              language={language}
              variant="toolbar"
              onOpenSummary={() => navigate('/business/dashboard/all-businesses')}
            />
          </Box>
          
          {/* Quick Actions */}
          <Box sx={{ 
            display: { xs: 'none', sm: 'flex' }, 
            gap: 1, 
            mr: 2 
          }}>
            {industryAllows('pos') && (
              <Button
                variant="contained"
                size="small"
                startIcon={<POSIcon />}
                component={Link}
                to="/business/pos-system/sales"
                sx={{
                  bgcolor: 'rgba(255,255,255,0.2)',
                  color: 'white',
                  '&:hover': {
                    bgcolor: 'rgba(255,255,255,0.3)'
                  }
                }}
              >
                POS সিস্টেম
              </Button>
            )}
            <Button
              variant="outlined"
              size="small"
              startIcon={<AddIcon />}
              onClick={handleAddProduct}
              sx={{
                borderColor: 'rgba(255,255,255,0.5)',
                color: 'white',
                '&:hover': {
                  borderColor: 'white',
                  bgcolor: 'rgba(255,255,255,0.1)'
                }
              }}
            >
              পণ্য যোগ করুন
            </Button>
          </Box>
          
          <NotificationBell refreshKey={activeBusinessId} sx={{ mr: 1 }} />

          {/* Language Switcher */}
          <IconButton 
            color="inherit" 
            onClick={handleLanguageMenuOpen}
            sx={{ mr: 1 }}
          >
            <LanguageIcon />
          </IconButton>
          
          {/* View Site Icon */}
          <IconButton 
            color="inherit" 
            component="a" 
            href="/" 
            target="_blank" 
            rel="noopener noreferrer"
            sx={{ mr: 1 }}
          >
            <PublicIcon />
          </IconButton>
          
          <IconButton
            color="inherit"
            onClick={handleProfileMenuOpen}
          >
            <Avatar sx={{ width: 32, height: 32, bgcolor: 'secondary.main' }}>
              {String(user?.firstName || user?.first_name || user?.name || user?.email || '').trim().charAt(0).toUpperCase() || undefined}
            </Avatar>
          </IconButton>
          
          {/* Profile Menu */}
          <Menu
            anchorEl={anchorEl}
            anchorOrigin={{
              vertical: 'bottom',
              horizontal: 'right',
            }}
            keepMounted
            transformOrigin={{
              vertical: 'top',
              horizontal: 'right',
            }}
            open={Boolean(anchorEl)}
            onClose={handleMenuClose}
            disableScrollLock={true}
          >
            <MenuItem component={Link} to="/business/dashboard/settings/profile" onClick={handleMenuClose}>
              <ListItemIcon>
                <PersonIcon fontSize="small" />
              </ListItemIcon>
              {t.profile}
            </MenuItem>
            <MenuItem component={Link} to="/business/dashboard/all-businesses" onClick={handleMenuClose}>
              <ListItemIcon>
                <StoreIcon fontSize="small" />
              </ListItemIcon>
              সব ব্যবসা (সারসংক্ষেপ)
            </MenuItem>
            {!(entitlements && entitlements.member) && (
              <MenuItem component={Link} to="/business/dashboard/settings/staff" onClick={handleMenuClose}>
                <ListItemIcon>
                  <PersonIcon fontSize="small" />
                </ListItemIcon>
                স্টাফ ও অনুমতি
              </MenuItem>
            )}
            {!(entitlements && entitlements.member) && (
              <MenuItem component={Link} to="/business/dashboard/settings/features" onClick={handleMenuClose}>
                <ListItemIcon>
                  <SettingsIcon fontSize="small" />
                </ListItemIcon>
                আরও সুবিধা
              </MenuItem>
            )}
            <MenuItem component={Link} to="/business/dashboard/approvals" onClick={handleMenuClose}>
              <ListItemIcon>
                <SettingsIcon fontSize="small" />
              </ListItemIcon>
              অনুমোদন
            </MenuItem>
            <MenuItem component={Link} to="/business/dashboard/settings" onClick={handleMenuClose}>
              <ListItemIcon>
                <SettingsIcon fontSize="small" />
              </ListItemIcon>
              {t.settings}
            </MenuItem>
            <Divider />
            <MenuItem onClick={handleLogout}>
              <ListItemIcon>
                <LogoutIcon fontSize="small" />
              </ListItemIcon>
              {t.logout}
            </MenuItem>
          </Menu>
          
          {/* Language Menu */}
          <Menu
            anchorEl={languageMenuAnchor}
            anchorOrigin={{
              vertical: 'bottom',
              horizontal: 'right',
            }}
            keepMounted
            transformOrigin={{
              vertical: 'top',
              horizontal: 'right',
            }}
            open={Boolean(languageMenuAnchor)}
            onClose={handleLanguageMenuClose}
            disableScrollLock={true}
          >
            <MenuItem 
              onClick={() => handleLanguageChange('bn')}
              selected={language === 'bn'}
            >
              {t.bangla}
            </MenuItem>
            <MenuItem 
              onClick={() => handleLanguageChange('en')}
              selected={language === 'en'}
            >
              {t.english}
            </MenuItem>
          </Menu>
        </Toolbar>
        
        {/* Navigation Tabs - Hidden on Mobile */}
        {!isMobile && (
          <Box sx={{ 
            borderBottom: 1, 
            borderColor: 'rgba(255,255,255,0.2)',
            background: 'linear-gradient(45deg, #3d1789 30%, #0a6abd 90%)'
          }}>
            <Tabs 
              value={safeTab} 
              onChange={handleTabChange}
              textColor="inherit"
              TabIndicatorProps={{
                style: { backgroundColor: 'white' }
              }}
              variant="scrollable"
              scrollButtons="auto"
              sx={{
                '& .MuiTab-root': {
                  color: 'rgba(255,255,255,0.8)',
                  '&.Mui-selected': {
                    color: 'white'
                  }
                }
              }}
            >
              {menuItems.map((item, index) => (
                <Tab 
                  key={item.text}
                  label={
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ...lockedSx(item.locked) }}>
                      {item.text}
                      <LockMark locked={item.locked} />
                      {item.hasSubMenu && (
                        <ArrowDownIcon sx={{ fontSize: 16 }} />
                      )}
                    </Box>
                  }
                  icon={item.icon}
                  iconPosition="start"
                  sx={{ minWidth: 120 }}
                  onMouseEnter={(e) => {
                    if (item.hasSubMenu) {
                      handleTransactionsMenuOpen(e);
                    }
                  }}
                  onClick={(e) => {
                    if (item.hasSubMenu) {
                      e.preventDefault();
                      handleTransactionsMenuOpen(e);
                    } else if (item.path) {
                      handleTabChange(e, index);
                    }
                  }}
                />
              ))}
            </Tabs>
            
            {/* Transactions Dropdown Menu */}
            <Menu
              anchorEl={transactionsMenuAnchor}
              open={Boolean(transactionsMenuAnchor)}
              onClose={handleTransactionsMenuClose}
              keepMounted
              MenuListProps={{
                onMouseEnter: handleTransactionsMenuEnter,
                onMouseLeave: handleTransactionsMenuClose,
              }}
              anchorOrigin={{
                vertical: 'bottom',
                horizontal: 'left',
              }}
              transformOrigin={{
                vertical: 'top',
                horizontal: 'left',
              }}
              disableScrollLock={true}
              sx={{
                mt: 1,
                '& .MuiPaper-root': {
                  backgroundColor: 'white',
                  minWidth: 200,
                  boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
                }
              }}
            >
              {(() => {
                const transactionsItem = menuItems.find(item => item.hasSubMenu && item.subItems);
                return transactionsItem?.subItems?.map((subItem, subIndex) => (
                  <MenuItem
                    key={subIndex}
                    onClick={() => {
                      handleTransactionsMenuClose();
                      navigate(subItem.path);
                    }}
                    selected={location.pathname === subItem.path || location.pathname.startsWith(subItem.path + '/')}
                    sx={{
                      '&:hover': {
                        backgroundColor: 'rgba(0, 0, 0, 0.04)',
                      },
                      '&.Mui-selected': {
                        backgroundColor: 'rgba(78, 39, 157, 0.08)',
                        '&:hover': {
                          backgroundColor: 'rgba(78, 39, 157, 0.12)',
                        },
                      },
                    }}
                  >
                    <ListItemIcon sx={{ minWidth: 40, color: 'inherit', ...lockedSx(subItem.locked) }}>
                      {subItem.icon}
                    </ListItemIcon>
                    <ListItemText primary={subItem.text} sx={lockedSx(subItem.locked)} />
                    <LockMark locked={subItem.locked} />
                  </MenuItem>
                ));
              })()}
            </Menu>
          </Box>
        )}
      </AppBarStyled>

      {/* Mobile Navigation Drawer */}
      <SwipeableDrawer
        anchor="left"
        open={mobileDrawerOpen}
        onClose={handleMobileDrawerClose}
        onOpen={() => setMobileDrawerOpen(true)}
        ModalProps={{
          keepMounted: true, // Better open performance on mobile.
        }}
        sx={{
          '& .MuiDrawer-paper': {
            width: 280,
            backgroundColor: 'white',
          },
        }}
      >
        <Box sx={{ p: 2, borderBottom: '1px solid #e0e0e0' }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="h6" sx={{ fontWeight: 600, color: 'primary.main' }}>
              {t.title}
            </Typography>
            <IconButton onClick={handleMobileDrawerClose}>
              <CloseIcon />
            </IconButton>
          </Box>
          {canSearch(entitlements) && (
            <Box sx={{ mt: 1.5 }}>
              <HeaderSearch key={activeBusinessId || 'default'} onOpened={handleMobileDrawerClose} onDark />
            </Box>
          )}
          <Box sx={{ mt: 1.5 }}>
            <BusinessSwitcher
              language={language}
              variant="drawer"
              onSwitched={handleMobileDrawerClose}
              onOpenSummary={() => {
                handleMobileDrawerClose();
                navigate('/business/dashboard/all-businesses');
              }}
            />
          </Box>
        </Box>
        
        <List component="nav" sx={{ p: 1 }}>
          {menuItems.map((item, index) => {
            if (item.hasSubMenu && item.subItems) {
              return (
                <React.Fragment key={item.text}>
                  <ListItem disablePadding>
                    <ListItemButton
                      onClick={(e) => {
                        // Toggle submenu on mobile - could expand/collapse here
                        handleMobileNavigation(item.path || '#');
                      }}
                      sx={{
                        '&.Mui-selected': {
                          backgroundColor: 'primary.light',
                          color: 'primary.contrastText',
                          '&:hover': {
                            backgroundColor: 'primary.light',
                          },
                        },
                      }}
                    >
                      <ListItemIcon sx={{ color: 'inherit' }}>
                        {item.icon}
                      </ListItemIcon>
                      <ListItemText primary={item.text} sx={lockedSx(item.locked)} />
                      <LockMark locked={item.locked} />
                      <ArrowDownIcon />
                    </ListItemButton>
                  </ListItem>
                  {/* Sub-menu items */}
                  {item.subItems.map((subItem, subIndex) => (
                    <ListItem key={`${item.text}-${subIndex}`} disablePadding sx={{ pl: 4 }}>
                      <ListItemButton
                        onClick={() => handleMobileNavigation(subItem.path)}
                        selected={location.pathname === subItem.path || location.pathname.startsWith(subItem.path + '/')}
                        sx={{
                          '&.Mui-selected': {
                            backgroundColor: 'primary.light',
                            color: 'primary.contrastText',
                            '&:hover': {
                              backgroundColor: 'primary.light',
                            },
                          },
                        }}
                      >
                        <ListItemIcon sx={{ color: 'inherit' }}>
                          {subItem.icon}
                        </ListItemIcon>
                        <ListItemText primary={subItem.text} sx={lockedSx(subItem.locked)} />
                        <LockMark locked={subItem.locked} />
                      </ListItemButton>
                    </ListItem>
                  ))}
                </React.Fragment>
              );
            }
            return (
              <ListItem key={item.text} disablePadding>
                <ListItemButton
                  onClick={() => handleMobileNavigation(item.path)}
                  selected={location.pathname === item.path || (item.path && location.pathname.startsWith(item.path + '/'))}
                  sx={{
                    '&.Mui-selected': {
                      backgroundColor: 'primary.light',
                      color: 'primary.contrastText',
                      '&:hover': {
                        backgroundColor: 'primary.light',
                      },
                    },
                  }}
                >
                  <ListItemIcon sx={{ color: 'inherit' }}>
                    {item.icon}
                  </ListItemIcon>
                  <ListItemText primary={item.text} sx={lockedSx(item.locked)} />
                  <LockMark locked={item.locked} />
                </ListItemButton>
              </ListItem>
            );
          })}
        </List>
        
        <Divider sx={{ my: 2 }} />
        
        {/* Quick Actions in Mobile Drawer */}
        <Box sx={{ p: 2 }}>
          <Typography variant="subtitle2" sx={{ mb: 2, fontWeight: 600, color: 'text.secondary' }}>
            দ্রুত কার্যক্রম
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {industryAllows('pos') && (
              <Button
                variant="contained"
                size="small"
                startIcon={<POSIcon />}
                fullWidth
                component={Link}
                to="/business/pos-system/sales"
                onClick={handleMobileDrawerClose}
                sx={{ justifyContent: 'flex-start' }}
              >
                POS সিস্টেম
              </Button>
            )}
            
            <Button
              variant="outlined"
              size="small"
              startIcon={<AddIcon />}
              fullWidth
              component={Link}
              to="/business/products/add"
              onClick={handleMobileDrawerClose}
              sx={{ justifyContent: 'flex-start' }}
            >
              পণ্য যোগ করুন
            </Button>
            
            <Button
              variant="outlined"
              size="small"
              startIcon={<InventoryIcon />}
              fullWidth
              component={Link}
              to="/business/products"
              onClick={handleMobileDrawerClose}
              sx={{ justifyContent: 'flex-start' }}
            >
              পণ্য দেখুন
            </Button>
          </Box>
        </Box>
      </SwipeableDrawer>

      {/* Mobile Floating Action Button */}
      {isMobile && (
        <Fab
          color="primary"
          aria-label="menu"
          onClick={handleMobileDrawerToggle}
          sx={{
            position: 'fixed',
            bottom: 16,
            right: 16,
            zIndex: 1000,
            display: { xs: 'flex', md: 'none' },
            background: 'linear-gradient(45deg, #4e279d 30%, #1275cb 90%)'
          }}
        >
          <MenuIcon />
        </Fab>
      )}
      
      {/* Main Content Area with Sidebar */}
      <Box sx={{ display: 'flex', pt: { xs: 8, md: 16 } }}>
        {/* Left Sidebar - Hidden on Mobile */}
        {!isMobile && (
          <Box
            sx={{
              width: 280,
              backgroundColor: 'white',
              borderRight: '1px solid #e0e0e0',
              minHeight: 'calc(100vh - 128px)',
              p: 2,
              position: 'sticky',
              top: 128,
            }}
          >
          {isPOSPage ? (
            // POS Sidebar
            <>
              <Typography 
                variant="h6" 
                sx={{ 
                  mb: 2, 
                  fontWeight: 600,
                  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                  backgroundClip: 'text',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  color: 'transparent',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                POS মেনু
              </Typography>
              
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {posSidebarItems.map((item, index) => {
                  // Different gradient colors for each button
                  const gradients = [
                    'linear-gradient(135deg, #4e279d 0%, #1275cb 100%)', // Sales - Blue to Purple
                    'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', // Transaction History - Purple
                    'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)', // Analysis - Pink to Red
                    'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)', // Configuration - Blue to Cyan
                    'linear-gradient(135deg, #fa709a 0%, #fee140 100%)', // Settings - Pink to Yellow
                  ];
                  const hoverGradients = [
                    'linear-gradient(135deg, #3d1f7d 0%, #0f5d9b 100%)', // Sales hover
                    'linear-gradient(135deg, #5568d3 0%, #6a4190 100%)',
                    'linear-gradient(135deg, #e084ea 0%, #e5475c 100%)',
                    'linear-gradient(135deg, #3e9bee 0%, #00d2ee 100%)',
                    'linear-gradient(135deg, #ea609a 0%, #eed130 100%)',
                  ];
                  const isActive = location.pathname === item.path || 
                    (item.path === '/business/pos-system/sales' && 
                     (location.pathname === '/business/pos-system' || location.pathname === '/business/pos-system/'));
                  
                  return (
                    <Button
                      key={index}
                      variant="contained"
                      startIcon={item.icon}
                      fullWidth
                      component={Link}
                      to={item.path}
                      sx={{
                        justifyContent: 'flex-start',
                        background: gradients[index] || gradients[0],
                        '&:hover': {
                          background: hoverGradients[index] || hoverGradients[0],
                        },
                        opacity: isActive ? 1 : 0.9,
                        boxShadow: isActive ? '0 4px 15px rgba(0,0,0,0.2)' : 'none',
                      }}
                    >
                      {item.text}
                    </Button>
                  );
                })}
              </Box>
            </>
          ) : isSettingsPage ? (
            // Settings Sidebar
            <>
              <Typography
                variant="h6"
                sx={{
                  mb: 2,
                  fontWeight: 600,
                  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                  backgroundClip: 'text',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  color: 'transparent',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                সেটিংস
              </Typography>

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Button
                  variant="contained"
                  startIcon={<SettingsIcon />}
                  fullWidth
                  component={Link}
                  to="/business/dashboard/settings"
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #3e9bee 0%, #00d2ee 100%)',
                    },
                  }}
                >
                  জেনারেল সেটিংস
                </Button>

                <Button
                  variant="contained"
                  startIcon={<StoreIcon />}
                  fullWidth
                  component={Link}
                  to="/business/dashboard/settings/business"
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #e084ea 0%, #e5475c 100%)',
                    },
                  }}
                >
                  ব্যবসা সেটিংস
                </Button>

                <Button
                  variant="contained"
                  startIcon={<SubscriptionIcon />}
                  fullWidth
                  component={Link}
                  to="/business/dashboard/settings/subscription"
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #ea609a 0%, #eed130 100%)',
                    },
                  }}
                >
                  সাবস্ক্রিপশন
                </Button>
              </Box>
            </>
          ) : isHalkhataPage ? (
            // Halkhata Sidebar
            <>
              <Typography 
                variant="h6" 
                sx={{ 
                  mb: 2, 
                  fontWeight: 600,
                  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                  backgroundClip: 'text',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  color: 'transparent',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                দ্রুত কার্যক্রম
              </Typography>
              
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Button
                  variant="contained"
                  startIcon={<HalkhataIcon />}
                  fullWidth
                  component={Link}
                  to="/business/dashboard/halkhata"
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #0f8980 0%, #2edf6d 100%)',
                    },
                  }}
                >
                  হালখাতা
                </Button>
                
                <Button
                  variant="contained"
                  startIcon={<MailIcon />}
                  fullWidth
                  component={Link}
                  to="/business/dashboard/halkhata/invitation"
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #5568d3 0%, #6a4190 100%)',
                    },
                  }}
                >
                  হালখাতা আমন্ত্রণ
                </Button>
                
                <Button
                  variant="contained"
                  startIcon={<SettingsIcon />}
                  fullWidth
                  component={Link}
                  to="/business/dashboard/halkhata/settings"
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #e084ea 0%, #e5475c 100%)',
                    },
                  }}
                >
                  হালখাতা সেটিংস
                </Button>
              </Box>
            </>
          ) : isHRPage ? (
            // HR Sidebar
            <>
              <Typography 
                variant="h6" 
                sx={{ 
                  mb: 2, 
                  fontWeight: 600,
                  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                  backgroundClip: 'text',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  color: 'transparent',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                মানব সম্পদ
              </Typography>
              
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Button
                  variant="contained"
                  startIcon={<HRIcon />}
                  fullWidth
                  component={Link}
                  to="/business/dashboard/hr"
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #5568d3 0%, #6a4190 100%)',
                    },
                    opacity: (location.pathname === '/business/dashboard/hr' || location.pathname === '/business/dashboard/employees') ? 1 : 0.9,
                    boxShadow: (location.pathname === '/business/dashboard/hr' || location.pathname === '/business/dashboard/employees') ? '0 4px 15px rgba(0,0,0,0.2)' : 'none',
                  }}
                >
                  মানব সম্পদ
                </Button>
                
                {isModuleEnabled('payroll') && industryAllows('payroll') && (
                  <Button
                    variant="contained"
                    startIcon={<AttachMoneyIcon />}
                    fullWidth
                    component={Link}
                    to="/business/dashboard/payroll"
                    sx={{
                      justifyContent: 'flex-start',
                      background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
                      '&:hover': {
                        background: 'linear-gradient(135deg, #e084ea 0%, #e5475c 100%)',
                      },
                      opacity: location.pathname === '/business/dashboard/payroll' ? 1 : 0.9,
                      boxShadow: location.pathname === '/business/dashboard/payroll' ? '0 4px 15px rgba(0,0,0,0.2)' : 'none',
                    }}
                  >
                    বেতন
                  </Button>
                )}
              </Box>
            </>
          ) : (
            // Regular Inventory Sidebar
            <>
              <Typography 
                variant="h6" 
                sx={{ 
                  mb: 2, 
                  fontWeight: 600,
                  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                  backgroundClip: 'text',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  color: 'transparent',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                দ্রুত কার্যক্রম
              </Typography>
              
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Button
                  variant="contained"
                  startIcon={<AddIcon />}
                  fullWidth
                  onClick={handleAddProduct}
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #5568d3 0%, #6a4190 100%)',
                    },
                  }}
                >
                  পণ্য যোগ করুন
                </Button>
                
                <Button
                  variant="contained"
                  startIcon={<CategoryIcon />}
                  fullWidth
                  component={Link}
                  to="/business/dashboard/products/categories"
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #e084ea 0%, #e5475c 100%)',
                    },
                  }}
                >
                  পন্য ক্যাটাগরি
                </Button>
                
                <Button
                  variant="contained"
                  startIcon={<BrandIcon />}
                  fullWidth
                  component={Link}
                  to="/business/dashboard/products/brands"
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #3e9bee 0%, #00d2ee 100%)',
                    },
                  }}
                >
                  ব্র্যান্ড
                </Button>
                
                <Button
                  variant="contained"
                  startIcon={<UnitsIcon />}
                  fullWidth
                  component={Link}
                  to="/business/dashboard/products/units"
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #ea609a 0%, #eed130 100%)',
                    },
                  }}
                >
                  ইউনিট সমূহ
                </Button>
                
                <Button
                  variant="contained"
                  startIcon={<VariationsIcon />}
                  fullWidth
                  component={Link}
                  to="/business/dashboard/products/variations"
                  sx={{
                    justifyContent: 'flex-start',
                    background: 'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)',
                    color: '#333',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #98ddea 0%, #eec6d3 100%)',
                    },
                  }}
                >
                  ভ্যারিয়েশান
                </Button>
              </Box>
            </>
          )}
        </Box>
        )}
        
        {/* Main Content */}
        <Box
          key={activeBusinessId || 'default'}
          component="main"
          sx={{
            backgroundColor: (theme) =>
              theme.palette.mode === 'light'
                ? theme.palette.grey[100]
                : theme.palette.grey[900],
            flexGrow: 1,
            minHeight: 'calc(100vh - 128px)',
            p: { xs: 2, md: 3 },
            width: '100%',
          }}
        >
          {planStatus === 'error' && <PlanLoadError onRetry={refreshPlan} />}
          <PackSuspense>
            <Routes>
            {isPOSPage ? (
              // POS Routes - relative to /business/pos-system/*
              <>
                <Route path="/sales" element={<PlanGate feature="pos"><SalesPage /></PlanGate>} />
                <Route path="/transaction-history" element={<PlanGate feature="pos"><TransactionHistory /></PlanGate>} />
                <Route path="/analytics" element={<PlanGate feature="pos"><AnalyticsPage /></PlanGate>} />
                <Route path="/configuration" element={<PlanGate feature="pos"><POSConfiguration /></PlanGate>} />
                <Route path="/settings" element={<Navigate to="/business/pos-system/configuration" replace />} />
                <Route path="/" element={<PlanGate feature="pos"><SalesPage /></PlanGate>} />
              </>
            ) : (
              // Inventory Dashboard Routes - relative to /business/dashboard/*
              <>
                <Route path="/" element={<Dashboard />} />
                <Route 
                  path="/products" 
                  element={
                    <ModuleProtectedRoute moduleId="inventory">
                      <PlanGate feature={['inventory', 'marketplace']}>
                        <ProductsPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/marketplace" 
                  element={
                    <ModuleProtectedRoute moduleId="inventory">
                      <PlanGate feature="marketplace">
                        <MarketplaceListingsPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                {/* No PlanGate: without the plan the page still lets the vendor disconnect */}
                <Route path="/daraz" element={<DarazPage />} />
                <Route path="/daraz/callback" element={<PlanGate feature="daraz"><DarazCallbackPage /></PlanGate>} />
                <Route 
                  path="/products/categories" 
                  element={
                    <ModuleProtectedRoute moduleId="inventory">
                      <PlanGate feature={['inventory', 'marketplace']}>
                        <CategoriesPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/products/brands" 
                  element={
                    <ModuleProtectedRoute moduleId="inventory">
                      <PlanGate feature={['inventory', 'marketplace']}>
                        <BrandsPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/products/units" 
                  element={
                    <ModuleProtectedRoute moduleId="inventory">
                      <PlanGate feature={['inventory', 'marketplace']}>
                        <UnitsPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/products/variations" 
                  element={
                    <ModuleProtectedRoute moduleId="inventory">
                      <PlanGate feature={['inventory', 'marketplace']}>
                        <VariationsPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/stock" 
                  element={
                    <ModuleProtectedRoute moduleId="inventory">
                      <PlanGate feature="inventory">
                        <StockPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/batch-expiry" 
                  element={
                    <ModuleProtectedRoute moduleId="inventory">
                      <PlanGate feature="batch_expiry">
                        <BatchExpiryPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/sales" 
                  element={
                    <ModuleProtectedRoute moduleId="sales">
                      <PlanGate feature="sales">
                        <SalesListPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/promotions" 
                  element={
                    <ModuleProtectedRoute moduleId="sales">
                      <PlanGate feature="promotions">
                        <PromotionsPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route
                  path="/restaurant"
                  element={
                    <ModuleProtectedRoute moduleId="sales">
                      <PlanGate feature="restaurant">
                        <RestaurantPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  }
                />
                <Route
                  path="/distribution"
                  element={
                    <ModuleProtectedRoute moduleId="sales">
                      <PlanGate feature="distribution">
                        <DistributionPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  }
                />
                <Route
                  path="/jewellery"
                  element={
                    <ModuleProtectedRoute moduleId="sales">
                      <PlanGate feature="precious_metals">
                        <JewelleryPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  }
                />
                <Route
                  path="/appointments"
                  element={
                    <ModuleProtectedRoute moduleId="sales">
                      <PlanGate feature={['appointments', 'recurring_billing']}>
                        <AppointmentsRecurringPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  }
                />
                <Route
                  path="/online-channel"
                  element={
                    <ModuleProtectedRoute moduleId="sales">
                      <PlanGate feature="courier">
                        <OnlineChannelPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  }
                />
                <Route 
                  path="/purchase" 
                  element={
                    <ModuleProtectedRoute moduleId="purchase">
                      <PlanGate feature="purchasing">
                        <PurchasePage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/returns" 
                  element={
                    <ModuleProtectedRoute moduleId="sales">
                      <PlanGate feature="sales">
                        <ReturnsPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/warranty" 
                  element={
                    <ModuleProtectedRoute moduleId="sales">
                      <PlanGate feature="serial_warranty">
                        <WarrantyPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/contacts" 
                  element={
                    <ModuleProtectedRoute moduleId="crm">
                      <PlanGate feature="customers">
                        <ContactsPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/customers" 
                  element={
                    <ModuleProtectedRoute moduleId="crm">
                      <PlanGate feature="customers">
                        <ContactsPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/analysis" 
                  element={
                    <ModuleProtectedRoute moduleId="reports">
                      <PlanGate feature="reports">
                        <AnalysisPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/report" 
                  element={
                    <ModuleProtectedRoute moduleId="reports">
                      <PlanGate feature="reports">
                        <ReportPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/accounting" 
                  element={
                    <ModuleProtectedRoute moduleId="accounting">
                      <PlanGate feature="accounting">
                        <AccountingPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/expenses" 
                  element={
                    <ModuleProtectedRoute moduleId="accounting">
                      <PlanGate feature="accounting">
                        <ExpensesPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/hr" 
                  element={
                    <ModuleProtectedRoute moduleId="hr">
                      <PlanGate feature="hr">
                        <HRPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/employees" 
                  element={
                    <ModuleProtectedRoute moduleId="hr">
                      <PlanGate feature="hr">
                        <HRPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/payroll" 
                  element={
                    <ModuleProtectedRoute moduleId="payroll">
                      <PlanGate feature="payroll">
                        <PayrollPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/halkhata" 
                  element={
                    <ModuleProtectedRoute moduleId="halkhata">
                      <PlanGate feature="khata">
                        <HalkhataPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/halkhata/invitation" 
                  element={
                    <ModuleProtectedRoute moduleId="halkhata">
                      <PlanGate feature="khata">
                        <HalkhataInvitationPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route 
                  path="/halkhata/settings" 
                  element={
                    <ModuleProtectedRoute moduleId="halkhata">
                      <PlanGate feature="khata">
                        <HalkhataSettingsPage />
                      </PlanGate>
                    </ModuleProtectedRoute>
                  } 
                />
                <Route path="/all-businesses" element={<OwnerSummaryPage />} />
                <Route path="/settings/profile" element={<ProfileSettingsPage />} />
                <Route path="/settings/business" element={<BusinessSettingsPage />} />
                <Route path="/settings/staff" element={<StaffPage />} />
                <Route path="/settings/features" element={<MoreFeaturesPage api={businessFeaturesApi} />} />
                <Route
                  path="/approvals"
                  element={<ApprovalsPage member={entitlements?.member ? { ...entitlements.member, userUuid: user?.id } : null} />}
                />
                <Route path="/settings/subscription" element={<SubscriptionSettingsPage />} />
                <Route path="/settings" element={<GeneralSettingsPage />} />
                <Route path="/upgrade" element={<UpgradePage />} />
                <Route path="/payment/result" element={<PaymentResultPage />} />
              </>
            )}
            </Routes>
          </PackSuspense>
        </Box>
      </Box>
    </Box>
  );
};

// Default dashboard home component
const Dashboard = () => {
  const { industryAllows } = usePlan();
  const [inventoryData, setInventoryData] = useState({
    totalProducts: 0,
    lowStockItems: 0,
    outOfStockItems: 0,
    totalValue: 0,
    stockUtilization: 0,
    todaySales: 0,
    todayTransactions: 0,
    halkhatadue: 0,
    categories: [],
    recentProducts: [],
    salesTrend: [],
    topProductsChart: [],
    stockSummary: [],
    lowStockProducts: [],
  });

  useEffect(() => {
    const fetchDashboard = async () => {
      try {
        const [dashRes, chartsRes] = await Promise.allSettled([
          reportApi.getDashboard(),
          reportApi.getDashboardCharts(7),
        ]);
        const data = dashRes.status === 'fulfilled' && dashRes.value ? dashRes.value : {};
        const charts = chartsRes.status === 'fulfilled' && chartsRes.value ? chartsRes.value : {};
        const ss = charts.stock_summary || {};
        setInventoryData((prev) => ({
          ...prev,
          totalProducts: ss.total_products ?? data.stock_items ?? 0,
          lowStockItems: ss.low_stock ?? data.low_stock_items ?? 0,
          outOfStockItems: ss.out_of_stock || 0,
          stockUtilization: ss.utilization_pct || 0,
          todaySales: Number(data.today_sales || 0),
          todayTransactions: data.today_transactions || 0,
          halkhatadue: Number(data.halkhata_due || 0),
          categories: Array.isArray(charts.categories) ? charts.categories : [],
          salesTrend: Array.isArray(charts.sales_vs_purchases) ? charts.sales_vs_purchases : [],
          topProductsChart: Array.isArray(charts.top_products) ? charts.top_products : [],
          lowStockProducts: Array.isArray(charts.low_stock_products) ? charts.low_stock_products : [],
          stockSummary: [
            { name: 'স্টকে আছে', count: Number(ss.in_stock || 0) },
            { name: 'কম স্টক', count: Number(ss.low_stock || 0) },
            { name: 'স্টক নেই', count: Number(ss.out_of_stock || 0) },
          ],
          recentProducts: (data.recent_sales || []).map((s) => ({
            id: s.order_uuid,
            name: s.order_number || '',
            sku: s.sale_type || 'pos',
            stockLevel: s.item_count || 0,
            reorderPoint: 0,
            status: s.status || 'completed',
            price: Number(s.total_amount || 0),
            unit: '',
          })),
        }));
      } catch (err) {
        console.error('Dashboard load error:', err);
      }
    };
    fetchDashboard();
  }, []);

  const getStatusColor = (status) => {
    switch (status) {
      case 'in_stock': return 'success';
      case 'low_stock': return 'warning';
      case 'out_of_stock': return 'error';
      default: return 'default';
    }
  };

  const getStatusText = (status) => {
    switch (status) {
      case 'in_stock': return 'স্টকে আছে';
      case 'low_stock': return 'কম স্টক';
      case 'out_of_stock': return 'স্টক নেই';
      default: return 'অজানা';
    }
  };

  return (
    <Box>
      <BillingStatusBanner />
      <UnlockMoreCard />
      <UpcomingPacksCard />
      {/* First Div - Statistics Cards */}
      <Box sx={{ mb: 4 }}>
        <Grid container spacing={3}>
          {/* Enhanced Statistics Cards */}
          <Grid item xs={12} sm={6} md={4} lg={2}>
            <Card sx={{ background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', color: 'white' }}>
              <CardContent sx={{ display: 'flex', alignItems: 'center', p: 3 }}>
                <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                  <InventoryIcon />
                </Avatar>
                <Box>
                  <Typography color="inherit" variant="body2" gutterBottom>
                    মোট পণ্য
                  </Typography>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    {inventoryData.totalProducts.toLocaleString()}
                  </Typography>
                </Box>
              </CardContent>
            </Card>
          </Grid>
          
          <Grid item xs={12} sm={6} md={4} lg={2}>
            <Card sx={{ background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)', color: 'white' }}>
              <CardContent sx={{ display: 'flex', alignItems: 'center', p: 3 }}>
                <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                  <AttachMoneyIcon />
                </Avatar>
                <Box>
                  <Typography color="inherit" variant="body2" gutterBottom>
                    আজকের বিক্রয়
                  </Typography>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    ৳{inventoryData.todaySales >= 100000
                      ? (inventoryData.todaySales / 100000).toFixed(1) + 'L'
                      : inventoryData.todaySales.toLocaleString()}
                  </Typography>
                </Box>
              </CardContent>
            </Card>
          </Grid>
          
          <Grid item xs={12} sm={6} md={4} lg={2}>
            <Card sx={{ background: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)', color: 'white' }}>
              <CardContent sx={{ display: 'flex', alignItems: 'center', p: 3 }}>
                <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                  <WarningIcon />
                </Avatar>
                <Box>
                  <Typography color="inherit" variant="body2" gutterBottom>
                    কম স্টক আইটেম
                  </Typography>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    {inventoryData.lowStockItems}
                  </Typography>
                </Box>
              </CardContent>
            </Card>
          </Grid>
          
          <Grid item xs={12} sm={6} md={4} lg={2}>
            <Card sx={{ background: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)', color: 'white' }}>
              <CardContent sx={{ display: 'flex', alignItems: 'center', p: 3 }}>
                <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                  <LocalShippingIcon />
                </Avatar>
                <Box>
                  <Typography color="inherit" variant="body2" gutterBottom>
                    স্টক নেই
                  </Typography>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    {inventoryData.outOfStockItems}
                  </Typography>
                </Box>
              </CardContent>
            </Card>
          </Grid>
          
          <Grid item xs={12} sm={6} md={4} lg={2}>
            <Card sx={{ background: 'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)', color: '#333' }}>
              <CardContent sx={{ display: 'flex', alignItems: 'center', p: 3 }}>
                <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.7)', mr: 2, width: 48, height: 48 }}>
                  <CategoryIcon />
                </Avatar>
                <Box>
                  <Typography color="inherit" variant="body2" gutterBottom>
                    আজকের লেনদেন
                  </Typography>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    {inventoryData.todayTransactions}
                  </Typography>
                </Box>
              </CardContent>
            </Card>
          </Grid>
          
          <Grid item xs={12} sm={6} md={4} lg={2}>
            <Card sx={{ background: 'linear-gradient(135deg, #ffecd2 0%, #fcb69f 100%)', color: '#333' }}>
              <CardContent sx={{ display: 'flex', alignItems: 'center', p: 3 }}>
                <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.7)', mr: 2, width: 48, height: 48 }}>
                  <TrendingUpIcon />
                </Avatar>
                <Box>
                  <Typography color="inherit" variant="body2" gutterBottom>
                    স্টক ব্যবহার
                  </Typography>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    {inventoryData.stockUtilization}%
                  </Typography>
                </Box>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Box>

      {/* Charts Section */}
      <Box sx={{ mb: 4 }}>
        <Grid container spacing={3}>
          {/* Sales Trend Chart */}
          <Grid item xs={12} md={8}>
            <Card>
              <CardContent>
                <Typography variant="h6" sx={{ fontWeight: 600, mb: 3 }}>
                  বিক্রয় ও ক্রয় প্রবণতা (গত ৭ দিন)
                </Typography>
                {inventoryData.salesTrend.length === 0 ? (
                  <Typography color="text.secondary" align="center" sx={{ py: 12 }}>কোনো বিক্রয় বা ক্রয়ের তথ্য নেই</Typography>
                ) : (
                  <ResponsiveContainer width="100%" height={300}>
                    <AreaChart
                      data={inventoryData.salesTrend}
                      margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0a6abd" stopOpacity={0.8}/>
                          <stop offset="95%" stopColor="#0a6abd" stopOpacity={0}/>
                        </linearGradient>
                        <linearGradient id="colorPurchases" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3d1789" stopOpacity={0.8}/>
                          <stop offset="95%" stopColor="#3d1789" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" />
                      <YAxis />
                      <RechartsTooltip />
                      <Legend />
                      <Area type="monotone" dataKey="sales" stroke="#0a6abd" fillOpacity={1} fill="url(#colorSales)" name="বিক্রয়" />
                      <Area type="monotone" dataKey="purchases" stroke="#3d1789" fillOpacity={1} fill="url(#colorPurchases)" name="ক্রয়" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </Grid>

          {/* Category Distribution Pie Chart */}
          <Grid item xs={12} md={4}>
            <Card>
              <CardContent>
                <Typography variant="h6" sx={{ fontWeight: 600, mb: 3 }}>
                  পণ্য বিভাগ বিতরণ
                </Typography>
                {inventoryData.categories.length === 0 ? (
                  <Typography color="text.secondary" align="center" sx={{ py: 12 }}>কোনো বিভাগ তথ্য নেই</Typography>
                ) : (
                  <ResponsiveContainer width="100%" height={300}>
                    <PieChart>
                      <Pie
                        data={inventoryData.categories}
                        cx="50%"
                        cy="50%"
                        labelLine={false}
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                        outerRadius={100}
                        fill="#8884d8"
                        dataKey="count"
                      >
                        {inventoryData.categories.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </Grid>

          {/* Top Products Bar Chart */}
          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="h6" sx={{ fontWeight: 600, mb: 3 }}>
                  শীর্ষ পণ্য (স্টক মূল্য)
                </Typography>
                {inventoryData.topProductsChart.length === 0 ? (
                  <Typography color="text.secondary" align="center" sx={{ py: 12 }}>কোনো মজুত পণ্যের মূল্য তথ্য নেই</Typography>
                ) : (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart
                      data={inventoryData.topProductsChart}
                      margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                    >
                      <defs>
                        <linearGradient id="colorBar" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0a6abd" stopOpacity={0.8}/>
                          <stop offset="95%" stopColor="#3d1789" stopOpacity={0.8}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" angle={-45} textAnchor="end" height={80} />
                      <YAxis />
                      <RechartsTooltip />
                      <Bar dataKey="value" fill="url(#colorBar)" radius={[8, 8, 0, 0]}>
                        {inventoryData.topProductsChart.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={index % 2 === 0 ? '#0a6abd' : '#3d1789'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </Grid>

          {/* Stock Health Summary Chart */}
          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="h6" sx={{ fontWeight: 600, mb: 3 }}>
                  স্টক অবস্থা সারসংক্ষেপ
                </Typography>
                {inventoryData.totalProducts === 0 ? (
                  <Typography color="text.secondary" align="center" sx={{ py: 12 }}>কোনো পণ্য যোগ করা হয়নি</Typography>
                ) : (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart
                      data={inventoryData.stockSummary}
                      margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" />
                      <YAxis allowDecimals={false} />
                      <RechartsTooltip />
                      <Bar dataKey="count" name="পণ্য সংখ্যা" radius={[6, 6, 0, 0]}>
                        <Cell fill="#4CAF50" />
                        <Cell fill="#FF9800" />
                        <Cell fill="#F44336" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Box>

      {/* Second Div - Main Content Sections */}
      <Box>
        <Grid container spacing={2}>
          {/* Recent Products */}
          <Grid item xs={12} lg={4}>
            <Paper sx={{ p: { xs: 2, sm: 3 }, height: '100%' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
                  সাম্প্রতিক পণ্য
                </Typography>
                <Button 
                  variant="outlined" 
                  size="small"
                  startIcon={<AddIcon />}
                >
                  নতুন পণ্য
                </Button>
              </Box>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>পণ্যের নাম</TableCell>
                      <TableCell align="right">স্টক</TableCell>
                      <TableCell align="right">মূল্য</TableCell>
                      <TableCell align="right">অবস্থা</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {inventoryData.recentProducts.map((product) => (
                      <TableRow key={product.id}>
                        <TableCell>
                          <Box>
                            <Typography variant="body2" sx={{ fontWeight: 500 }}>
                              {product.name}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {product.category}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell align="right">
                          {product.stockLevel} {product.unit}
                        </TableCell>
                        <TableCell align="right">৳{product.price}</TableCell>
                        <TableCell align="right">
                          <Chip 
                            label={getStatusText(product.status)} 
                            color={getStatusColor(product.status)}
                            size="small" 
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          </Grid>

          {/* Categories Breakdown */}
          <Grid item xs={12} lg={4}>
            <Paper sx={{ p: { xs: 2, sm: 3 }, height: '100%' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
                  পণ্য বিভাগ
                </Typography>
                <Button variant="outlined" size="small">
                  সব দেখুন
                </Button>
              </Box>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>বিভাগ</TableCell>
                      <TableCell align="right">পণ্য সংখ্যা</TableCell>
                      <TableCell align="right">শতকরা হার</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {inventoryData.categories.map((category) => (
                      <TableRow key={category.name}>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center' }}>
                            <Box 
                              sx={{ 
                                width: 12, 
                                height: 12, 
                                borderRadius: '50%', 
                                backgroundColor: category.color,
                                mr: 2
                              }} 
                            />
                            <Typography variant="body2" sx={{ fontWeight: 500 }}>
                              {category.name}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell align="right">{category.count}</TableCell>
                        <TableCell align="right">
                          {((category.count / inventoryData.totalProducts) * 100).toFixed(1)}%
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          </Grid>

          {/* Low Stock Alert */}
          <Grid item xs={12} lg={4}>
            <Paper sx={{ p: { xs: 2, sm: 3 }, height: '100%' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
                  কম স্টক সতর্কতা
                </Typography>
                {industryAllows('pos') && (
                  <Button 
                    variant="outlined" 
                    size="small"
                    startIcon={<POSIcon />}
                    component={Link}
                    to="/business/pos-system/sales"
                  >
                    POS সিস্টেম
                  </Button>
                )}
              </Box>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {inventoryData.lowStockProducts.length === 0 ? (
                  <Typography variant="body2" color="text.secondary" align="center" sx={{ py: 3 }}>
                    কম স্টকের কোনো পণ্য নেই
                  </Typography>
                ) : inventoryData.lowStockProducts.map((item) => {
                  const out = Number(item.available_quantity || 0) <= 0;
                  return (
                    <Paper
                      key={item.product_uuid || item.name}
                      sx={{
                        p: 2,
                        bgcolor: out ? '#ffebee' : '#fff3e0',
                        border: `1px solid ${out ? '#f44336' : '#ffcc02'}`,
                      }}
                    >
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Box>
                          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                            {item.name}
                          </Typography>
                          <Typography variant="body2" color={out ? 'error.main' : 'warning.main'}>
                            {out ? 'স্টক নেই' : `মাত্র ${item.available_quantity} টি বাকি (সীমা ${item.alert_quantity})`}
                          </Typography>
                        </Box>
                        <Button
                          variant="contained"
                          size="small"
                          color={out ? 'error' : 'warning'}
                          component={Link}
                          to="/business/dashboard/purchase"
                        >
                          স্টক করুন
                        </Button>
                      </Box>
                    </Paper>
                  );
                })}
              </Box>
            </Paper>
          </Grid>
        </Grid>
      </Box>
    </Box>
  );
};

export default InventoryDashboard; 
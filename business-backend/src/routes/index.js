const express = require('express');
const router = express.Router();
const healthController = require('../controllers/healthController');
const dbController = require('../controllers/dbController');
const authController = require('../controllers/authController');
const AuthMiddleware = require('../middleware/authMiddleware');
const Roles = require('../auth/roles');
const { requireAuthUnlessPublic } = require('../middleware/requireAuthUnlessPublic');
const { requireFeature, requireFeatureBy } = require('../middleware/entitlements');
const { requirePermission } = require('../middleware/permissions');
const planRoutes = require('./planRoutes');
const CompanyContextMiddleware = require('../middleware/companyContextMiddleware');
const authRoutes = require('./authRoutes');
const locationRoutes = require('./locationRoutes');
const adminLocationRoutes = require('./adminLocationRoutes');
const adminSubscriptionPlanRoutes = require('./adminSubscriptionPlanRoutes');
const subscriptionPlanRoutes = require('./subscriptionPlanRoutes');
const marketplaceRoutes = require('./marketplaceRoutes');
const adminMarketplaceRoutes = require('./adminMarketplaceRoutes');
const businessTypeRoutes = require('./businessTypeRoutes');
const adminBusinessTypeRoutes = require('./adminBusinessTypeRoutes');
const businessTypeCategoryRoutes = require('./businessTypeCategoryRoutes');
const adminBusinessTypeCategoryRoutes = require('./adminBusinessTypeCategoryRoutes');
const businessesRoutes = require('./businessesRoutes');
const adminBusinessesRoutes = require('./adminBusinessesRoutes');
const masterUnitRoutes = require('./masterUnitRoutes');
const adminMasterUnitRoutes = require('./adminMasterUnitRoutes');
const businessRoutes = require('./businessRoutes');
const catalogRoutes = require('./catalogRoutes');
const paymentRoutes = require('./paymentRoutes');
const tenantRoutes = require('./tenantRoutes');
const tenantSettingsRoutes = require('./tenantSettingsRoutes');
const moduleRoutes = require('./moduleRoutes');
const moduleCategoryRoutes = require('./moduleCategoryRoutes');
const tenantModuleRoutes = require('./tenantModuleRoutes');
const salesRoutes = require('./salesRoutes');
const warrantyRoutes = require('./warrantyRoutes');
const posRoutes = require('./posRoutes');
const reportRoutes = require('./reportRoutes');
const financeRoutes = require('./financeRoutes');
const subscriptionRoutes = require('./subscriptionRoutes');
const inventoryRoutes = require('./inventoryRoutes');
const customerRoutes = require('./customerRoutes');
const purchasingRoutes = require('./purchasingRoutes');
const hrRoutes = require('./hrRoutes');
const branchRoutes = require('./branchRoutes');
const logisticsRoutes = require('./logisticsRoutes');
const notificationRoutes = require('./notificationRoutes');

/**
 * Main Routes
 * Base path: /api/v1
 */

// Health check
router.get('/', healthController.info.bind(healthController));

// Populate req.user from Authorization: Bearer <token> (GiLab access token)
router.use(AuthMiddleware.attachUserFromToken);

// Default deny: everything below needs a login unless listed in routes/publicRoutes.js
router.use(requireAuthUnlessPublic);

// Database info (platform admins only)
router.get(
  '/db/info',
  AuthMiddleware.requireRoles(Roles.PLATFORM_ADMIN_ROLES),
  (req, res) => dbController.getInfo(req, res),
);

// Users from auth server (fixed companyId = GRAMEEN_BAZAAR_ID). Platform admins only.
// Mirrors /api/v1/auth/users but is exposed at /api/v1/users
router.get(
  '/users',
  AuthMiddleware.requireRoles(Roles.PLATFORM_ADMIN_ROLES),
  (req, res) => authController.getUsers(req, res),
);

// Automatically attach company_id / companyId to request body
// when GRAMEEN_BAZAAR_ATTACH_COMPANY_ID=true and GRAMEEN_BAZAAR_ID is set.
router.use(CompanyContextMiddleware.attachCompanyId);

// Auth routes
router.use('/auth', authRoutes);

// Location routes (public)
router.use('/locations', locationRoutes);

// Subscription plans (public read - no auth)
router.use('/subscription-plans', subscriptionPlanRoutes);

// Admin-only location routes
router.use('/admin/locations', adminLocationRoutes);

// Admin-only subscription plan write (admin, super_admin)
router.use('/admin/subscription-plans', adminSubscriptionPlanRoutes);

// Marketplace public routes (no auth)
router.use('/marketplace', marketplaceRoutes);

// Admin marketplace management (admin, super_admin)
router.use('/admin/marketplace', adminMarketplaceRoutes);

// Business types (public read)
router.use('/business-types', businessTypeRoutes);

// Industry taxonomy catalog (public read, Phase 4 sign-up)
router.use('/industries', require('./industryRoutes'));

// Business type write (admin, super_admin, grameen_bazaar_admin)
router.use('/admin/business-types', adminBusinessTypeRoutes);

// Business type categories (public read)
router.use('/business-type-categories', businessTypeCategoryRoutes);

// Business type category write (admin, super_admin, grameen_bazaar_admin)
router.use('/admin/business-type-categories', adminBusinessTypeCategoryRoutes);

// Businesses (public read)
router.use('/businesses', businessesRoutes);

// Businesses write (admin, super_admin, grameen_bazaar_admin)
router.use('/admin/businesses', adminBusinessesRoutes);

// Master units (public read)
router.use('/master-units', masterUnitRoutes);

// Master units write (admin, super_admin, grameen_bazaar_admin, manager, support)
router.use('/admin/master-units', adminMasterUnitRoutes);

// Business routes
router.use('/business', businessRoutes);

// Vendor onboarding: first business setup (tenant + business + warehouse + modules)
router.use('/onboarding', require('./onboardingRoutes'));

// Tenant resource routes
router.use('/tenant', tenantRoutes);

// Tenant self-service settings routes
router.use('/tenant/settings', tenantSettingsRoutes);

// Per-tenant module configuration and billing routes
router.use('/tenant/modules', tenantModuleRoutes);

// Catalog / product routes
router.use('/catalog', requirePermission('catalog'), catalogRoutes);

// Marketplace seller management (publish products to Grameen Bazaar, Phase 8 S8)
router.use('/marketplace-seller', requireFeature('marketplace'), requirePermission('catalog'), require('./marketplaceSellerRoutes'));

// Payment routes
router.use('/payment', paymentRoutes);

// Modules (admin: full CRUD; other roles: read-only)
router.use('/modules', moduleRoutes);

// Module categories (admin: full CRUD; other roles: read-only)
router.use('/module-categories', moduleCategoryRoutes);

// Sales routes (mobile checkout + desktop POS sync)
router.use('/sales', requireFeature('sales'), requirePermission('sales'), salesRoutes);

// Warranty lookup (invoice / phone / serial / IMEI) and claims
router.use('/warranty', requireFeature('serial_warranty'), requirePermission('warranty'), warrantyRoutes);

// POS routes (business-frontend posService + POS endpoints)
router.use('/pos', requireFeature('pos'), requirePermission('sales'), posRoutes);

// Report routes (mobile dashboard)
router.use('/reports', requireFeature('reports'), requirePermission('reports'), reportRoutes);

// Finance / Halkhata + Accounting routes
router.use(
  '/finance',
  requireFeatureBy((req) => (req.path.startsWith('/halkhata') ? 'khata' : 'accounting')),
  requirePermission('finance'),
  financeRoutes,
);

// Inventory management (warehouses, stock, movements, adjustments)
router.use('/inventory', requireFeature('inventory'), requirePermission('inventory'), inventoryRoutes);

// Customer management (CRM: customers, purchase history, balance)
router.use('/customers', requireFeature('customers'), requirePermission('customers'), customerRoutes);

// Purchasing management (suppliers, purchase orders, goods receipt, returns)
router.use('/purchasing', requireFeature('purchasing'), requirePermission('purchasing'), purchasingRoutes);

// Staff of the tenant (owner only): add by mobile, role, scope, suspend, remove
router.use('/staff', require('./staffRoutes'));

// Branches of the active business (every plan)
router.use('/branches', requirePermission('branches'), branchRoutes);

// HR + Payroll (departments, employees, attendance, leave, payroll)
router.use('/hr', requireFeature('hr'), requirePermission('hr'), hrRoutes);

// Logistics (delivery orders, Steadfast + Pathao courier integrations)
router.use('/logistics', requireFeature('courier'), requirePermission('logistics'), logisticsRoutes);

// Daraz marketplace connection (owner only; the plan gate is per route, see darazRoutes)
router.use('/daraz', require('./darazRoutes'));

// Notifications (FCM push, device tokens, notification inbox)
router.use('/notifications', notificationRoutes);

// Subscription routes (frontend ModuleService: /subscription/plans, /current, /upgrade)
router.use('/subscription', subscriptionRoutes);

// Bulk CSV/Excel import and business backup/export
router.use('/data', require('./dataRoutes'));

// Approval override check and security/finance audit log
router.use('/audit-logs', require('./auditLogRoutes'));

// Approval queue for staff purchase orders and stock adjustments (rules: owner only)
router.use('/approvals', require('./approvalRoutes'));

// Per business settings: invoice prefix and texts, weekly off days, holidays, warehouse branches
router.use('/business-settings', require('./businessSettingsRoutes'));

// "More features": optional modules of the active business (changes: owner only)
router.use('/business-features', require('./businessFeatureRoutes'));

// Header bell: live alerts, limited to what the caller may read
router.use('/alerts', require('./alertRoutes'));

// Files on records (private storage); rights follow the record
router.use('/attachments', require('./attachmentRoutes'));

// Promotions, coupons & customer loyalty pack
router.use('/promotions', requireFeature('promotions'), requirePermission('sales'), require('./promotionRoutes'));

// Restaurant & Kitchen pack (Phase 7 Pack 3)
router.use('/restaurant', requireFeature('restaurant'), requirePermission('sales'), require('./restaurantRoutes'));

// Distribution & Dealer pack (Phase 7 Pack 4)
router.use('/distribution', requireFeature('distribution'), requirePermission('sales'), require('./distributionRoutes'));

// Precious Metals / Jewellery pack (Phase 7 Pack 5)
router.use('/jewellery', requireFeature('precious_metals'), requirePermission('sales'), require('./jewelleryRoutes'));

// Appointment & Queue pack (Phase 7 Pack 6a)
router.use('/appointments', requireFeature('appointments'), requirePermission('sales'), require('./appointmentRoutes'));

// Recurring Billing & Subscriptions pack (Phase 7 Pack 6b)
router.use('/recurring', requireFeature('recurring_billing'), requirePermission('sales'), require('./recurringRoutes'));

// Online / F-commerce Channel pack (Phase 7 Pack 7)
router.use('/online-channel', requireFeature('courier'), requirePermission('sales'), require('./fcommerceRoutes'));

// Plans (public list) and the caller's entitlements
router.use('/', planRoutes);

module.exports = router;


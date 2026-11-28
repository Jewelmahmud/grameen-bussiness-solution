import React from 'react';
import { Box, CircularProgress } from '@mui/material';

/**
 * Lazy-loaded screens grouped by capability pack (ADR-010).
 * Keeps pack bundles code-split from the core dashboard shell.
 */
export const SalesPage = React.lazy(() => import('../pages/inventory/SalesPage'));
export const TransactionHistory = React.lazy(() => import('../pages/inventory/TransactionHistory'));
export const AnalyticsPage = React.lazy(() => import('../pages/inventory/AnalyticsPage'));
export const POSConfiguration = React.lazy(() => import('../pages/inventory/POSConfiguration'));
export const WarrantyPage = React.lazy(() => import('../pages/inventory/WarrantyPage'));
export const HRPage = React.lazy(() => import('../pages/inventory/HRPage'));
export const PayrollPage = React.lazy(() => import('../pages/inventory/PayrollPage'));
export const BatchExpiryPage = React.lazy(() => import('./BatchExpiryPage'));
export const PromotionsPage = React.lazy(() => import('./PromotionsPage'));
export const RestaurantPage = React.lazy(() => import('./RestaurantPage'));
export const DistributionPage = React.lazy(() => import('./DistributionPage'));
export const JewelleryPage = React.lazy(() => import('./JewelleryPage'));
export const AppointmentsRecurringPage = React.lazy(() => import('./AppointmentsRecurringPage'));
export const OnlineChannelPage = React.lazy(() => import('./OnlineChannelPage'));

export const PACK_SCREENS = Object.freeze({
  pos_retail_operations: Object.freeze({
    SalesPage,
    TransactionHistory,
    AnalyticsPage,
    POSConfiguration,
  }),
  warranty_repair_jobs: Object.freeze({
    WarrantyPage,
  }),
  hr_payroll_attendance: Object.freeze({
    HRPage,
    PayrollPage,
  }),
  batch_serial_expiry: Object.freeze({
    BatchExpiryPage,
  }),
  promotions_loyalty: Object.freeze({
    PromotionsPage,
  }),
  restaurant_kitchen: Object.freeze({
    RestaurantPage,
  }),
  distribution_dealer: Object.freeze({
    DistributionPage,
  }),
  precious_metals: Object.freeze({
    JewelleryPage,
  }),
  appointment_queue: Object.freeze({
    AppointmentsRecurringPage,
  }),
  subscription_recurring_billing: Object.freeze({
    AppointmentsRecurringPage,
  }),
  online_marketplace_channel: Object.freeze({
    OnlineChannelPage,
  }),
});

export const PackSuspense = ({ children }) => (
  <React.Suspense
    fallback={(
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress size={28} />
      </Box>
    )}
  >
    {children}
  </React.Suspense>
);

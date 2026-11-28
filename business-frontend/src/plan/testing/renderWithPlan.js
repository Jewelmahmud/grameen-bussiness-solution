import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { PlanProvider } from '../../contexts/PlanContext';

const UpgradeProbe = () => {
  const { search } = useLocation();
  return <div>UPGRADE {search}</div>;
};

/**
 * Renders `ui` at `path` with a PlanProvider whose entitlements come from `entitlements`
 * (an object, a Promise, or an Error to reject with). /business/dashboard/upgrade shows a probe.
 */
export function renderWithPlan(ui, { entitlements, path = '/business/dashboard/x', upgradeRoute = true } = {}) {
  const fetchEntitlements = jest.fn(() => {
    if (entitlements instanceof Error) return Promise.reject(entitlements);
    return Promise.resolve(entitlements);
  });
  const service = { fetchEntitlements, fetchPlans: jest.fn() };
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <PlanProvider service={service}>
        <Routes>
          {upgradeRoute && <Route path="/business/dashboard/upgrade" element={<UpgradeProbe />} />}
          <Route path="*" element={ui} />
        </Routes>
      </PlanProvider>
    </MemoryRouter>,
  );
  return { ...view, fetchEntitlements };
}

export const FREE = { planCode: 'vendor_free', legacy: false, free: true, features: ['marketplace'], limits: {}, requestedPlanCode: null };
export const DOKANDAR = {
  planCode: 'dokandar', legacy: false, free: false, features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports'], limits: {}, requestedPlanCode: null,
};

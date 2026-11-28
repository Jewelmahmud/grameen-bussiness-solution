import React from 'react';
import { render, screen, act } from '@testing-library/react';
import { PACK_SCREENS, PackSuspense } from '../lazyPackScreens';

const LAZY_TYPE = Symbol.for('react.lazy');

describe('lazyPackScreens', () => {
  it('registers React.lazy screen components by capability pack', () => {
    expect(PACK_SCREENS.pos_retail_operations.SalesPage.$$typeof).toBe(LAZY_TYPE);
    expect(PACK_SCREENS.pos_retail_operations.TransactionHistory.$$typeof).toBe(LAZY_TYPE);
    expect(PACK_SCREENS.pos_retail_operations.AnalyticsPage.$$typeof).toBe(LAZY_TYPE);
    expect(PACK_SCREENS.pos_retail_operations.POSConfiguration.$$typeof).toBe(LAZY_TYPE);
    expect(PACK_SCREENS.warranty_repair_jobs.WarrantyPage.$$typeof).toBe(LAZY_TYPE);
    expect(PACK_SCREENS.hr_payroll_attendance.HRPage.$$typeof).toBe(LAZY_TYPE);
    expect(PACK_SCREENS.hr_payroll_attendance.PayrollPage.$$typeof).toBe(LAZY_TYPE);
  });

  it('PackSuspense renders a spinner while a lazy screen resolves and then renders it', async () => {
    let resolveScreen;
    const LazyScreen = React.lazy(
      () => new Promise((resolve) => {
        resolveScreen = () => resolve({ default: () => <div>LOADED PACK SCREEN</div> });
      }),
    );

    render(
      <PackSuspense>
        <LazyScreen />
      </PackSuspense>,
    );

    expect(screen.getByRole('progressbar')).toBeInTheDocument();

    await act(async () => {
      resolveScreen();
    });

    expect(await screen.findByText('LOADED PACK SCREEN')).toBeInTheDocument();
  });
});

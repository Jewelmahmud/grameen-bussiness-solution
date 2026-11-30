import React from 'react';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import PlanGate from '../PlanGate';
import UnlockMoreCard from '../UnlockMoreCard';
import UpcomingPacksCard from '../UpcomingPacksCard';
import { renderWithPlan, FREE, DOKANDAR } from '../testing/renderWithPlan';

// usePlans() uses the real service by default: make it fail so the fallback plan list is used.
jest.mock('../../services/planService', () => ({ planService: { fetchEntitlements: jest.fn(), fetchPlans: jest.fn() } }));
const { planService } = require('../../services/planService');

beforeEach(() => planService.fetchPlans.mockRejectedValue(new Error('offline')));

const gate = (feature) => <PlanGate feature={feature}><div>REAL SCREEN</div></PlanGate>;

describe('PlanGate', () => {
  it('shows the screen when the plan includes the feature', async () => {
    renderWithPlan(gate('pos'), { entitlements: DOKANDAR });
    expect(await screen.findByText('REAL SCREEN')).toBeInTheDocument();
  });

  it('shows the unlock page instead of the screen when locked', async () => {
    renderWithPlan(gate('accounting'), { entitlements: FREE });
    expect(await screen.findByText('হিসাব আপনার বর্তমান প্ল্যানে নেই')).toBeInTheDocument();
    expect(screen.queryByText('REAL SCREEN')).not.toBeInTheDocument();
    expect(screen.getByText('ব্যবসায়ী')).toBeInTheDocument();
  });

  it('highlights the plan asked for at sign-up', async () => {
    renderWithPlan(gate('pos'), { entitlements: { ...FREE, requestedPlanCode: 'dokandar' } });
    expect(await screen.findByText('দোকানদার')).toBeInTheDocument();
    expect(screen.getByText('সাইন-আপের সময় আপনি এই প্ল্যান বেছে নিয়েছিলেন')).toBeInTheDocument();
  });

  it('does not show the sign-up note when the suggested plan was not the one asked for', async () => {
    renderWithPlan(gate('accounting'), { entitlements: { ...FREE, requestedPlanCode: 'dokandar' } });
    expect(await screen.findByText('ব্যবসায়ী')).toBeInTheDocument();
    expect(screen.queryByText('সাইন-আপের সময় আপনি এই প্ল্যান বেছে নিয়েছিলেন')).not.toBeInTheDocument();
  });

  it('upgrade button opens the upgrade page with that plan', async () => {
    renderWithPlan(gate('pos'), { entitlements: FREE });
    fireEvent.click(await screen.findByRole('button', { name: 'আপগ্রেড করুন' }));
    expect(screen.getByText('UPGRADE ?plan=dokandar')).toBeInTheDocument();
  });

  it('waits with a progress indicator while entitlements are loading instead of mounting the screen', () => {
    renderWithPlan(gate('pos'), { entitlements: new Promise(() => {}) });
    expect(screen.queryByText('REAL SCREEN')).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('offers a retry instead of a type screen when the permissions cannot be loaded', async () => {
    const { fetchEntitlements } = renderWithPlan(gate('pos'), { entitlements: new Error('down') });
    expect(await screen.findByText('অনুমতির তথ্য আনা যায়নি')).toBeInTheDocument();
    expect(screen.queryByText('REAL SCREEN')).not.toBeInTheDocument();
    fetchEntitlements.mockResolvedValue(DOKANDAR);
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByText('REAL SCREEN')).toBeInTheDocument();
  });

  it('shows a core screen when the permissions cannot be loaded (the API still enforces)', async () => {
    renderWithPlan(gate('sales'), { entitlements: new Error('down') });
    expect(await screen.findByText('REAL SCREEN')).toBeInTheDocument();
    expect(screen.queryByText('অনুমতির তথ্য আনা যায়নি')).not.toBeInTheDocument();
  });

  it('a platform admin, with every feature and no business type, sees the screen', async () => {
    renderWithPlan(gate('hr'), { entitlements: { bypass: true, features: ['hr'] } });
    expect(await screen.findByText('REAL SCREEN')).toBeInTheDocument();
  });

  it('accepts several features and opens when any is included', async () => {
    renderWithPlan(gate(['inventory', 'marketplace']), { entitlements: FREE });
    expect(await screen.findByText('REAL SCREEN')).toBeInTheDocument();
  });

  it('a feature no plan has still offers the upgrade page', async () => {
    renderWithPlan(gate('nope'), { entitlements: FREE });
    fireEvent.click(await screen.findByRole('button', { name: 'আপগ্রেড করুন' }));
    expect(screen.getByText(/^UPGRADE\s*$/)).toBeInTheDocument();
  });
});

describe('UnlockMoreCard', () => {
  it('lists inventory (স্টক) for free vendors and hides modules switched off for the business', async () => {
    const isModuleEnabled = (mod) => mod !== 'hr' && mod !== 'accounting';
    renderWithPlan(<UnlockMoreCard isModuleEnabled={isModuleEnabled} />, { entitlements: FREE });
    expect(await screen.findByText('স্টক')).toBeInTheDocument();
    expect(screen.getByText('পিওএস')).toBeInTheDocument();
    expect(screen.queryByText('এইচআর')).not.toBeInTheDocument();
    expect(screen.queryByText('হিসাব')).not.toBeInTheDocument();
  });

  it('in pack mode lists only core/pack features locked by tier, not features from other industries', async () => {
    const pharmacyDokandar = {
      planCode: 'dokandar',
      legacy: false,
      free: false,
      features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports'],
      industry: {
        featureMode: 'packs',
        subIndustryId: 'pharmacy_medical_retail',
        packs: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'],
      },
    };
    renderWithPlan(<UnlockMoreCard />, { entitlements: pharmacyDokandar });
    expect(await screen.findByText('হিসাব')).toBeInTheDocument();
    expect(screen.queryByText('এইচআর')).not.toBeInTheDocument();
    expect(screen.queryByText('ওয়ারেন্টি ও IMEI')).not.toBeInTheDocument();
  });
});

describe('PlanGate in pack mode and UpcomingPacksCard', () => {
  const pharmacyByabshayi = {
    planCode: 'byabshayi',
    legacy: false,
    free: false,
    features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'warehouses', 'stock_transfer', 'batch_expiry'],
    industry: {
      featureMode: 'packs',
      subIndustryId: 'pharmacy_medical_retail',
      packs: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'],
    },
  };

  const pharmacyDokandar = {
    planCode: 'dokandar',
    legacy: false,
    free: false,
    features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports'],
    industry: {
      featureMode: 'packs',
      subIndustryId: 'pharmacy_medical_retail',
      packs: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'],
    },
  };

  const coldStorageByabshayi = {
    planCode: 'byabshayi',
    legacy: false,
    free: false,
    features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'warehouses', 'stock_transfer'],
    industry: {
      featureMode: 'packs',
      subIndustryId: 'food_agri_processing_cold_chain',
      packs: ['inventory_warehouse', 'batch_serial_expiry', 'cold_storage'],
    },
  };

  it('shows PackUnavailable (not LockedFeature) when a feature is outside the business packs', async () => {
    renderWithPlan(gate('serial_warranty'), { entitlements: pharmacyByabshayi });
    expect(await screen.findByText('ওয়ারেন্টি ও IMEI এই ব্যবসার ক্যাটাগরিতে অন্তর্ভুক্ত নয়')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ড্যাশবোর্ডে ফিরে যান' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'আপগ্রেড করুন' })).not.toBeInTheDocument();
  });

  it('still shows LockedFeature when a core/pack feature is locked by tier', async () => {
    renderWithPlan(gate('accounting'), { entitlements: pharmacyDokandar });
    expect(await screen.findByText('হিসাব আপনার বর্তমান প্ল্যানে নেই')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'আপগ্রেড করুন' })).toBeInTheDocument();
  });

  it('UpcomingPacksCard renders nothing without an industry block, or for Pharmacy (all built/partial)', async () => {
    const { fetchEntitlements: fetchDokandar } = renderWithPlan(<UpcomingPacksCard />, { entitlements: DOKANDAR });
    await waitFor(() => expect(fetchDokandar).toHaveBeenCalled());
    expect(screen.queryByText('আপনার ব্যবসার জন্য শীঘ্রই আসছে')).not.toBeInTheDocument();

    const { fetchEntitlements: fetchAdmin } = renderWithPlan(<UpcomingPacksCard />, { entitlements: { bypass: true, features: [] } });
    await waitFor(() => expect(fetchAdmin).toHaveBeenCalled());
    expect(screen.queryByText('আপনার ব্যবসার জন্য শীঘ্রই আসছে')).not.toBeInTheDocument();

    const { fetchEntitlements: fetchPharmacy } = renderWithPlan(<UpcomingPacksCard />, { entitlements: pharmacyByabshayi });
    await waitFor(() => expect(fetchPharmacy).toHaveBeenCalled());
    expect(screen.queryByText('আপনার ব্যবসার জন্য শীঘ্রই আসছে')).not.toBeInTheDocument();
  });

  it('UpcomingPacksCard renders unbuilt packs for Cold Chain in pack mode', async () => {
    renderWithPlan(<UpcomingPacksCard />, { entitlements: coldStorageByabshayi });
    expect(await screen.findByText('আপনার ব্যবসার জন্য শীঘ্রই আসছে')).toBeInTheDocument();
    expect(screen.getByText(/কোল্ড স্টোরেজ.*শীঘ্রই আসছে/)).toBeInTheDocument();
  });
});

describe('PlanGate for a business filtered by type', () => {
  const NARROWED = {
    planCode: 'enterprise',
    features: ['inventory', 'batch_expiry'],
    industry: { subIndustryId: 'p', packs: ['batch_serial_expiry'] },
  };
  const MORE = 'আরও সুবিধা চালু করুন';
  const Where = () => <div>AT {useLocation().pathname}</div>;

  it('shows a screen of the business type', async () => {
    renderWithPlan(gate('batch_expiry'), { entitlements: NARROWED });
    expect(await screen.findByText('REAL SCREEN')).toBeInTheDocument();
  });

  it('refuses a screen outside the type, with no switch for a pack that cannot be added', async () => {
    renderWithPlan(gate('restaurant'), { entitlements: NARROWED });
    expect(await screen.findByText('রেস্তোরাঁ ও কিচেন এই ব্যবসার ক্যাটাগরিতে অন্তর্ভুক্ত নয়')).toBeInTheDocument();
    expect(screen.queryByText('REAL SCREEN')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: MORE })).not.toBeInTheDocument();
  });

  it('offers More features when the screen belongs to an optional pack', async () => {
    renderWithPlan(<>{gate('courier')}<Where /></>, { entitlements: NARROWED });
    fireEvent.click(await screen.findByRole('button', { name: MORE }));
    expect(screen.getByText('AT /business/dashboard/settings/features')).toBeInTheDocument();
  });

  it('does not offer it to staff, who cannot change it', async () => {
    renderWithPlan(gate('courier'), { entitlements: { ...NARROWED, member: { role: 'manager', permissions: {} } } });
    expect(await screen.findByText('কুরিয়ার এই ব্যবসার ক্যাটাগরিতে অন্তর্ভুক্ত নয়')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: MORE })).not.toBeInTheDocument();
  });
});

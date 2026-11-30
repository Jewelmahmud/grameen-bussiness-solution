import React from 'react';
import { renderHook, waitFor, act } from '@testing-library/react';
import { PlanProvider, usePlan, usePlans } from '../PlanContext';
import { BusinessProvider, useBusiness } from '../../business/BusinessContext';
import { createPlanService } from '../../services/planService';
import { FALLBACK_PLANS } from '../../config/plans';

const API_PLANS = [{ code: 'vendor_free', name: 'গ্রামীণ ভেন্ডর', nameEn: 'Grameen Vendor', monthly: 0, annual: 0, free: true, popular: false, features: ['marketplace'], limits: { products: 100 } }];
const ENTITLEMENTS = { planCode: 'vendor_free', legacy: false, free: true, features: ['marketplace'], limits: { products: 100 }, usage: { products: 7 } };

describe('planService', () => {
  it('reads the public plan list', async () => {
    const http = { get: jest.fn().mockResolvedValue({ data: { success: true, data: API_PLANS } }) };
    await expect(createPlanService(http, () => null).fetchPlans()).resolves.toEqual(API_PLANS);
    expect(http.get).toHaveBeenCalledWith('/plans');
  });

  it('passes business_type_uuid when fetching tailored plans for a business type', async () => {
    const http = { get: jest.fn().mockResolvedValue({ data: { success: true, data: API_PLANS } }) };
    await expect(createPlanService(http, () => null).fetchPlans('bt-pharm')).resolves.toEqual(API_PLANS);
    expect(http.get).toHaveBeenCalledWith('/plans', { params: { business_type_uuid: 'bt-pharm' } });
  });

  it("reads the signed-in tenant's entitlements with the access token", async () => {
    const http = { get: jest.fn().mockResolvedValue({ data: { success: true, data: ENTITLEMENTS } }) };
    await expect(createPlanService(http, () => 'tok').fetchEntitlements()).resolves.toEqual(ENTITLEMENTS);
    expect(http.get).toHaveBeenCalledWith('/me/entitlements', { headers: { Authorization: 'Bearer tok' } });
  });

  it('has no entitlements when signed out', async () => {
    const http = { get: jest.fn() };
    await expect(createPlanService(http, () => null).fetchEntitlements()).resolves.toBeNull();
    expect(http.get).not.toHaveBeenCalled();
  });

  it('sends X-Business-Id from getBusinessId or explicit argument', async () => {
    const http = { get: jest.fn().mockResolvedValue({ data: { success: true, data: ENTITLEMENTS } }) };
    const svc = createPlanService(http, () => 'tok', () => 'biz-1');
    await svc.fetchEntitlements();
    expect(http.get).toHaveBeenCalledWith('/me/entitlements', {
      headers: { Authorization: 'Bearer tok', 'X-Business-Id': 'biz-1' },
    });
    await svc.fetchEntitlements('biz-2');
    expect(http.get).toHaveBeenLastCalledWith('/me/entitlements', {
      headers: { Authorization: 'Bearer tok', 'X-Business-Id': 'biz-2' },
    });
  });
});

describe('PlanProvider', () => {
  const wrapper = (service) => ({ children }) => <PlanProvider service={service}>{children}</PlanProvider>;

  it('loads entitlements and answers feature checks', async () => {
    const service = { fetchEntitlements: jest.fn().mockResolvedValue(ENTITLEMENTS), fetchPlans: jest.fn() };
    const { result } = renderHook(() => usePlan(), { wrapper: wrapper(service) });
    await waitFor(() => expect(result.current.entitlements).toEqual(ENTITLEMENTS));
    expect(result.current.allows('marketplace')).toBe(true);
    expect(result.current.allows('pos')).toBe(false);
  });

  it('while loading, only core features belong to the business', () => {
    const service = { fetchEntitlements: jest.fn(() => new Promise(() => {})), fetchPlans: jest.fn() };
    const { result } = renderHook(() => usePlan(), { wrapper: wrapper(service) });
    expect(result.current.status).toBe('loading');
    expect(result.current.loading).toBe(true);
    expect(result.current.industryAllows('pos')).toBe(false);
    expect(result.current.industryAllows('sales')).toBe(true);
    expect(result.current.industryAllows(['pos', 'inventory'])).toBe(true);
    expect(result.current.industryAllows(null)).toBe(true);
  });

  it('reports an error when the permissions cannot be loaded, and recovers on a retry', async () => {
    const service = { fetchEntitlements: jest.fn().mockRejectedValue(new Error('down')), fetchPlans: jest.fn() };
    const { result } = renderHook(() => usePlan(), { wrapper: wrapper(service) });
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.loading).toBe(false);
    expect(result.current.entitlements).toBeNull();
    expect(result.current.industryAllows('pos')).toBe(false);
    expect(result.current.industryAllows('sales')).toBe(true);
    // the plan check stays open: the API still enforces it
    expect(result.current.allows('pos')).toBe(true);

    service.fetchEntitlements.mockResolvedValue(ENTITLEMENTS);
    await act(() => result.current.refresh());
    expect(result.current.status).toBe('ready');
    expect(result.current.entitlements).toEqual(ENTITLEMENTS);
  });

  it('treats an answer without permissions as not known', async () => {
    const service = { fetchEntitlements: jest.fn().mockResolvedValue(null), fetchPlans: jest.fn() };
    const { result } = renderHook(() => usePlan(), { wrapper: wrapper(service) });
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.industryAllows('pos')).toBe(false);
  });

  it('keeps the data and stays ready while the same business is refreshed', async () => {
    const service = { fetchEntitlements: jest.fn().mockResolvedValue(ENTITLEMENTS), fetchPlans: jest.fn() };
    const { result } = renderHook(() => usePlan(), { wrapper: wrapper(service) });
    await waitFor(() => expect(result.current.status).toBe('ready'));

    service.fetchEntitlements.mockReturnValue(new Promise(() => {}));
    act(() => { result.current.refresh(); });
    expect(result.current.status).toBe('ready');
    expect(result.current.loading).toBe(false);
    expect(result.current.entitlements).toEqual(ENTITLEMENTS);
  });

  it('keeps the data when a refresh of the same business fails', async () => {
    const service = { fetchEntitlements: jest.fn().mockResolvedValue(ENTITLEMENTS), fetchPlans: jest.fn() };
    const { result } = renderHook(() => usePlan(), { wrapper: wrapper(service) });
    await waitFor(() => expect(result.current.status).toBe('ready'));

    service.fetchEntitlements.mockRejectedValue(new Error('down'));
    await act(() => result.current.refresh());
    expect(result.current.status).toBe('ready');
    expect(result.current.entitlements).toEqual(ENTITLEMENTS);
  });

  it('never shows the modules of the previous business while the new one loads', async () => {
    const storageMap = new Map([['accessToken', 'tok']]);
    const storage = {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k),
    };
    const api = {
      listBusinesses: jest.fn().mockResolvedValue([
        { business_uuid: 'biz-a', business_name: 'A', is_primary: true, is_active: true },
        { business_uuid: 'biz-b', business_name: 'B', is_primary: false, is_active: true },
      ]),
    };
    const A = { planCode: 'byabshayi', legacy: false, features: ['pos', 'sales'] };
    const service = {
      fetchEntitlements: jest.fn((id) => (id === 'biz-b' ? new Promise(() => {}) : Promise.resolve(A))),
      fetchPlans: jest.fn(),
    };
    const seen = [];
    const combined = ({ children }) => (
      <BusinessProvider api={api} storage={storage}>
        <PlanProvider service={service}>{children}</PlanProvider>
      </BusinessProvider>
    );
    const { result } = renderHook(() => {
      const value = { plan: usePlan(), business: useBusiness() };
      seen.push([value.business.activeBusinessId, value.plan.entitlements]);
      return value;
    }, { wrapper: combined });
    await waitFor(() => expect(result.current.business.businesses).toHaveLength(2));
    await waitFor(() => expect(result.current.plan.status).toBe('ready'));

    await act(async () => { result.current.business.switchBusiness('biz-b'); });
    expect(result.current.plan.status).toBe('loading');
    expect(result.current.plan.entitlements).toBeNull();
    expect(result.current.plan.industryAllows('pos')).toBe(false);
    // not even in the first render after the switch
    const afterSwitch = seen.filter(([id]) => id === 'biz-b');
    expect(afterSwitch.length).toBeGreaterThan(0);
    expect(afterSwitch.map(([, entitlements]) => entitlements)).toEqual(afterSwitch.map(() => null));
  });

  it('reloads after a plan change', async () => {
    const service = { fetchEntitlements: jest.fn().mockResolvedValue(ENTITLEMENTS), fetchPlans: jest.fn() };
    const { result } = renderHook(() => usePlan(), { wrapper: wrapper(service) });
    await waitFor(() => expect(service.fetchEntitlements).toHaveBeenCalledTimes(1));
    await act(() => result.current.refresh());
    expect(service.fetchEntitlements).toHaveBeenCalledTimes(2);
  });

  it('re-fetches entitlements when the active business changes and exposes industry helpers', async () => {
    const storageMap = new Map([['accessToken', 'tok']]);
    const storage = {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k),
    };
    const businessApiMock = {
      listBusinesses: jest.fn().mockResolvedValue([
        { business_uuid: 'biz-pharmacy', business_name: 'Pharmacy', is_primary: true, is_active: true },
        { business_uuid: 'biz-grocery', business_name: 'Grocery', is_primary: false, is_active: true },
      ]),
    };
    const PHARMACY_ENT = {
      planCode: 'byabshayi',
      legacy: false,
      features: ['marketplace', 'pos', 'inventory', 'batch_expiry'],
      industry: {
        featureMode: 'packs',
        subIndustryId: 'pharmacy_medical_retail',
        packs: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'],
      },
    };
    const GROCERY_ENT = {
      planCode: 'byabshayi',
      legacy: false,
      features: ['marketplace', 'pos', 'inventory'],
      industry: {
        featureMode: 'packs',
        subIndustryId: 'retail_supermarkets_ecommerce',
        packs: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'promotions_loyalty'],
      },
    };
    const service = {
      fetchEntitlements: jest.fn((bizId) => Promise.resolve(bizId === 'biz-grocery' ? GROCERY_ENT : PHARMACY_ENT)),
      fetchPlans: jest.fn(),
    };
    const combinedWrapper = ({ children }) => (
      <BusinessProvider api={businessApiMock} storage={storage}>
        <PlanProvider service={service}>{children}</PlanProvider>
      </BusinessProvider>
    );
    const { result } = renderHook(() => ({ plan: usePlan(), business: useBusiness() }), { wrapper: combinedWrapper });

    await waitFor(() => expect(result.current.plan.entitlements).toEqual(PHARMACY_ENT));
    expect(result.current.plan.packMode).toBe(true);
    expect(result.current.plan.industryAllows('batch_expiry')).toBe(true);
    expect(result.current.plan.industryAllows('serial_warranty')).toBe(false);
    expect(result.current.plan.upcomingPacks).toEqual([]);

    await act(async () => {
      result.current.business.switchBusiness('biz-grocery');
    });

    await waitFor(() => expect(result.current.plan.entitlements).toEqual(GROCERY_ENT));
    expect(service.fetchEntitlements).toHaveBeenCalledWith('biz-grocery');
    expect(result.current.plan.industryAllows('batch_expiry')).toBe(false);
    expect(result.current.plan.upcomingPacks.map((p) => p.id)).toEqual([]);
  });

  it('ignores stale entitlement responses when a newer refresh completes first', async () => {
    let resolveFirst;
    let resolveSecond;
    const first = new Promise((r) => { resolveFirst = r; });
    const second = new Promise((r) => { resolveSecond = r; });
    const service = {
      fetchEntitlements: jest.fn()
        .mockReturnValueOnce(first)
        .mockReturnValueOnce(second),
      fetchPlans: jest.fn(),
    };
    const { result } = renderHook(() => usePlan(), { wrapper: wrapper(service) });

    act(() => { result.current.refresh(); });
    const newer = { planCode: 'byabshayi', legacy: false, features: ['accounting'] };
    const older = { planCode: 'vendor_free', legacy: false, features: ['marketplace'] };

    await act(async () => { resolveSecond(newer); });
    await waitFor(() => expect(result.current.entitlements).toEqual(newer));

    await act(async () => { resolveFirst(older); });
    expect(result.current.entitlements).toEqual(newer);
  });
});

describe('usePlans', () => {
  it('shows the fallback list at once and the API plans when they arrive', async () => {
    const service = { fetchPlans: jest.fn().mockResolvedValue(API_PLANS) };
    const { result } = renderHook(() => usePlans(service));
    expect(result.current).toBe(FALLBACK_PLANS);
    await waitFor(() => expect(result.current[0].audience).toBeUndefined());
    expect(result.current.map((p) => p.id)).toEqual(['vendor_free']);
  });

  it('keeps the fallback list if the API fails', async () => {
    const service = { fetchPlans: jest.fn().mockRejectedValue(new Error('down')) };
    const { result } = renderHook(() => usePlans(service));
    await waitFor(() => expect(service.fetchPlans).toHaveBeenCalled());
    expect(result.current).toBe(FALLBACK_PLANS);
  });

  it('re-fetches tailored plans when businessTypeUuid changes', async () => {
    const service = { fetchPlans: jest.fn().mockResolvedValue(API_PLANS) };
    const { rerender } = renderHook(
      ({ bt }) => usePlans(service, bt),
      { initialProps: { bt: null } },
    );
    await waitFor(() => expect(service.fetchPlans).toHaveBeenCalledWith());
    rerender({ bt: 'bt-pharm' });
    await waitFor(() => expect(service.fetchPlans).toHaveBeenCalledWith('bt-pharm'));
  });
});

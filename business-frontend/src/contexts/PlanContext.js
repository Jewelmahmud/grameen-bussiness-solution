import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { planService } from '../services/planService';
import { FALLBACK_PLANS, mergePlans } from '../config/plans';
import { planAllows } from '../config/planFeatures';
import { coreAllows, industryAllows, isPackMode, upcomingPacksOf } from '../config/packs';
import { useOptionalBusiness } from '../business/BusinessContext';

const PlanContext = createContext(null);

/**
 * Entitlements of the signed-in tenant/business (plan, features, limits, industry packs, usage).
 * `status`: 'loading' | 'ready' | 'error'. `entitlements` is null unless it belongs to the active
 * business, and until it is ready only core features count as the business's own.
 */
export const PlanProvider = ({ children, service = planService }) => {
  const businessCtx = useOptionalBusiness();
  const activeBusinessId = businessCtx?.activeBusinessId || null;
  // What was last fetched, and for which business.
  const [fetched, setFetched] = useState({ businessId: activeBusinessId, data: null, status: 'loading' });
  const requestIdRef = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    // A refresh of a business already loaded keeps its data on screen.
    const keeps = (previous) => previous.status === 'ready' && previous.businessId === activeBusinessId;
    const failed = (previous) => (keeps(previous) ? previous : { businessId: activeBusinessId, data: null, status: 'error' });
    setFetched((previous) => (keeps(previous) ? previous : { businessId: activeBusinessId, data: null, status: 'loading' }));
    try {
      const data = activeBusinessId
        ? await service.fetchEntitlements(activeBusinessId)
        : await service.fetchEntitlements();
      if (requestId === requestIdRef.current) {
        setFetched((previous) => (data ? { businessId: activeBusinessId, data, status: 'ready' } : failed(previous)));
      }
    } catch (e) {
      if (requestId === requestIdRef.current) {
        setFetched(failed);
      }
    }
  }, [service, activeBusinessId]);

  useEffect(() => { refresh(); }, [refresh]);

  // Right after a business switch the data on hand is the previous business's: never show it.
  const current = fetched.businessId === activeBusinessId;
  const entitlements = current ? fetched.data : null;
  const status = current ? fetched.status : 'loading';

  const value = useMemo(() => ({
    entitlements,
    status,
    loading: status === 'loading',
    refresh,
    // Open while unknown: the API still enforces what the plan allows.
    allows: (feature) => planAllows(entitlements, feature),
    industryAllows: (feature) => (status === 'ready' ? industryAllows(entitlements, feature) : coreAllows(feature)),
    packMode: isPackMode(entitlements),
    upcomingPacks: upcomingPacksOf(entitlements),
  }), [entitlements, status, refresh]);

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
};

export const usePlan = () => {
  const context = useContext(PlanContext);
  if (!context) throw new Error('usePlan must be used within a PlanProvider');
  return context;
};

/** Plans for pricing and sign-up: fallback list at once, API values (optionally tailored to a business type) when they arrive. */
export function usePlans(service = planService, businessTypeUuid = null) {
  const [plans, setPlans] = useState(FALLBACK_PLANS);
  useEffect(() => {
    let current = true;
    const req = businessTypeUuid ? service.fetchPlans(businessTypeUuid) : service.fetchPlans();
    Promise.resolve(req)
      .then((apiPlans) => { if (current) setPlans(mergePlans(apiPlans)); })
      .catch(() => {});
    return () => { current = false; };
  }, [service, businessTypeUuid]);
  return plans;
}

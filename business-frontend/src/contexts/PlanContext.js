import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { planService } from '../services/planService';
import { FALLBACK_PLANS, mergePlans } from '../config/plans';
import { planAllows } from '../config/planFeatures';
import { industryAllows, isPackMode, upcomingPacksOf } from '../config/packs';
import { useOptionalBusiness } from '../business/BusinessContext';

const PlanContext = createContext(null);

/** Entitlements of the signed-in tenant/business (plan, features, limits, industry packs, usage). */
export const PlanProvider = ({ children, service = planService }) => {
  const businessCtx = useOptionalBusiness();
  const activeBusinessId = businessCtx?.activeBusinessId || null;
  const [entitlements, setEntitlements] = useState(null);
  const [loading, setLoading] = useState(true);
  const requestIdRef = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const data = activeBusinessId
        ? await service.fetchEntitlements(activeBusinessId)
        : await service.fetchEntitlements();
      if (requestId === requestIdRef.current) {
        setEntitlements(data);
      }
    } catch (e) {
      if (requestId === requestIdRef.current) {
        // Unknown: show everything; the API still enforces what the plan/business allows.
        setEntitlements(null);
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [service, activeBusinessId]);

  useEffect(() => { refresh(); }, [refresh]);

  const value = useMemo(() => ({
    entitlements,
    loading,
    refresh,
    allows: (feature) => planAllows(entitlements, feature),
    industryAllows: (feature) => industryAllows(entitlements, feature),
    packMode: isPackMode(entitlements),
    upcomingPacks: upcomingPacksOf(entitlements),
  }), [entitlements, loading, refresh]);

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

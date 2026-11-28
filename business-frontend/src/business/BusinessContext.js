import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { businessApi } from '../services/ErpApiService';
import {
  BUSINESS_CHANGED_EVENT,
  getStoredBusinessId,
  persistActiveBusiness,
  pickActiveBusiness,
} from './businessData';

const BusinessContext = createContext(null);

export const BusinessProvider = ({ children, api = businessApi, storage }) => {
  const [businesses, setBusinesses] = useState([]);
  const [activeBusiness, setActiveBusiness] = useState(null);
  const [activeBusinessId, setActiveBusinessId] = useState(() => getStoredBusinessId(storage));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    const token = store ? store.getItem('accessToken') : null;
    if (!token) {
      setBusinesses([]);
      setActiveBusiness(null);
      setActiveBusinessId(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const raw = await api.listBusinesses();
      const list = Array.isArray(raw) ? raw.filter((b) => b && b.business_uuid && b.is_active !== false) : [];
      setBusinesses(list);

      const storedId = getStoredBusinessId(store);
      const chosen = pickActiveBusiness(list, storedId);
      setActiveBusiness(chosen);
      if (chosen) {
        persistActiveBusiness(chosen, store);
        setActiveBusinessId(chosen.business_uuid);
      }
    } catch (err) {
      setError(err?.message || 'ব্যবসার তালিকা লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, [api, storage]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const switchBusiness = useCallback((businessUuid) => {
    const next = businesses.find((b) => b.business_uuid === businessUuid);
    if (!next) return false;
    if (next.business_uuid === activeBusinessId && activeBusiness?.business_uuid === next.business_uuid) {
      return true;
    }

    const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    persistActiveBusiness(next, store);
    setActiveBusiness(next);
    setActiveBusinessId(next.business_uuid);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(BUSINESS_CHANGED_EVENT, {
          detail: { business: next, business_uuid: next.business_uuid },
        }),
      );
    }
    return true;
  }, [businesses, activeBusinessId, activeBusiness, storage]);

  const value = useMemo(() => ({
    businesses,
    activeBusiness,
    activeBusinessId,
    loading,
    error,
    switchBusiness,
    refresh,
  }), [businesses, activeBusiness, activeBusinessId, loading, error, switchBusiness, refresh]);

  return <BusinessContext.Provider value={value}>{children}</BusinessContext.Provider>;
};

export const useBusiness = () => {
  const context = useContext(BusinessContext);
  if (!context) throw new Error('useBusiness must be used within a BusinessProvider');
  return context;
};

/** Safe read for components that may render in isolated tests without BusinessProvider. */
export const useOptionalBusiness = () => useContext(BusinessContext);

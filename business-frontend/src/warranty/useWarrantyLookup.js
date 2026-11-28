import { useCallback, useState } from 'react';
import { warrantyApi } from '../services/ErpApiService';
import { normalizeWarranty } from './warrantyData';

/** Counter lookup: invoice, phone, serial or IMEI → sold units with validity. */
export function useWarrantyLookup(api = warrantyApi) {
  const [state, setState] = useState({ query: '', results: [], loading: false, error: null, searched: false });

  const search = useCallback(async (raw) => {
    const q = String(raw || '').trim();
    if (q.length < 2) return;
    setState((s) => ({ ...s, query: q, loading: true, error: null }));
    try {
      const rows = await api.lookup(q);
      setState({ query: q, results: (rows || []).map(normalizeWarranty), loading: false, error: null, searched: true });
    } catch (error) {
      setState({ query: q, results: [], loading: false, error, searched: true });
    }
  }, [api]);

  return { ...state, search };
}

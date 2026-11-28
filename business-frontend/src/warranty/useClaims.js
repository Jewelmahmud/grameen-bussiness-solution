import { useCallback, useEffect, useState } from 'react';
import { warrantyApi } from '../services/ErpApiService';
import { normalizeClaim } from './warrantyData';

/** Warranty claims list with create and status moves. */
export function useClaims(api = warrantyApi, { status } = {}) {
  const [state, setState] = useState({ claims: [], loading: true, error: null });

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const rows = await api.listClaims(status ? { status } : {});
      setState({ claims: (rows || []).map(normalizeClaim), loading: false, error: null });
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error }));
    }
  }, [api, status]);

  useEffect(() => { reload(); }, [reload]);

  const create = useCallback(async (warrantyId, body) => {
    const created = await api.createClaim(warrantyId, body);
    await reload(); // the list shows product / customer joined on the server
    return created;
  }, [api, reload]);

  const move = useCallback(async (claimId, body) => {
    const updated = await api.updateClaim(claimId, body);
    setState((s) => ({
      ...s,
      claims: s.claims.map((c) => (c.id === claimId ? {
        ...c,
        status: updated.status,
        resolutionType: updated.resolution_type || c.resolutionType,
        cost: updated.cost !== undefined && updated.cost !== null ? Number(updated.cost) : c.cost,
      } : c)),
    }));
    return updated;
  }, [api]);

  return { ...state, reload, create, move };
}

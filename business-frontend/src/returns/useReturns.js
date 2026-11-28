import { useCallback, useEffect, useState } from 'react';
import { returnsApi } from '../services/ErpApiService';
import { normalizeReturn } from './returnsData';

/** Returns list with approve / reject from the Grameen Business API. */
export function useReturns(api = returnsApi) {
  const [state, setState] = useState({ returns: [], loading: true, error: null });

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const rows = await api.listReturns();
      setState({ returns: (rows || []).map(normalizeReturn), loading: false, error: null });
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error }));
    }
  }, [api]);

  useEffect(() => { reload(); }, [reload]);

  const decide = useCallback(async (id, call) => {
    const updated = await call(id);
    setState((s) => ({
      ...s,
      returns: s.returns.map((r) => (r.id === id
        ? { ...r, status: updated.status, refundAmount: Number(updated.refund_amount ?? r.refundAmount) }
        : r)),
    }));
  }, []);

  const approve = useCallback((id) => decide(id, api.approveReturn), [api, decide]);
  const reject = useCallback((id) => decide(id, api.rejectReturn), [api, decide]);

  return { ...state, reload, approve, reject };
}

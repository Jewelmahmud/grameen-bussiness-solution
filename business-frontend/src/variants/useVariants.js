import { useCallback, useEffect, useState } from 'react';
import { catalogApi } from '../services/ErpApiService';
import { normalizeVariant, buildVariantPayload } from './variantsData';

/** Variants of one product, with create / update / remove against the API. */
export function useVariants(productUuid, api = catalogApi) {
  const [state, setState] = useState({ variants: [], loading: false, error: null });

  const reload = useCallback(async () => {
    if (!productUuid) {
      setState({ variants: [], loading: false, error: null });
      return;
    }
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const rows = await api.listVariants(productUuid);
      setState({ variants: (rows || []).map(normalizeVariant), loading: false, error: null });
    } catch (error) {
      setState({ variants: [], loading: false, error });
    }
  }, [api, productUuid]);

  useEffect(() => { reload(); }, [reload]);

  const create = useCallback(async (form) => {
    const row = await api.createVariant(productUuid, buildVariantPayload(form));
    setState((s) => ({ ...s, variants: [...s.variants, normalizeVariant(row)] }));
  }, [api, productUuid]);

  const update = useCallback(async (id, form) => {
    const row = await api.updateVariant(productUuid, id, buildVariantPayload(form));
    setState((s) => ({ ...s, variants: s.variants.map((v) => (v.id === id ? normalizeVariant(row) : v)) }));
  }, [api, productUuid]);

  const remove = useCallback(async (id) => {
    await api.deleteVariant(productUuid, id);
    setState((s) => ({ ...s, variants: s.variants.filter((v) => v.id !== id) }));
  }, [api, productUuid]);

  return { ...state, reload, create, update, remove };
}

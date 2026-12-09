import { useCallback, useEffect, useState } from 'react';
import { marketplace } from '../api';

/**
 * Products from the Grameen Business marketplace API, with paging.
 * `api` can be replaced in tests.
 */
export function useProducts({ category, search, location, minPrice, maxPrice, sort } = {}, api = marketplace) {
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ items: [], total: 0, limit: 20, loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  // New filters start again from the first page.
  useEffect(() => { setPage(1); }, [category, search, location, minPrice, maxPrice, sort]);

  useEffect(() => {
    let current = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    api.listProducts({ category, search, location, minPrice, maxPrice, sort, page })
      .then((result) => {
        if (current) setState({ items: result.items, total: result.total, limit: result.limit || 20, loading: false, error: null });
      })
      .catch((error) => {
        if (current) setState((s) => ({ ...s, items: [], loading: false, error }));
      });
    return () => { current = false; };
  }, [api, category, search, location, minPrice, maxPrice, sort, page, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    ...state,
    page,
    setPage,
    pageCount: Math.max(1, Math.ceil(state.total / (state.limit || 20))),
    retry,
  };
}

/** One marketplace product; notFound when it is not (or no longer) listed. */
export function useProduct(id, api = marketplace) {
  const [state, setState] = useState({ product: null, loading: true, error: null, notFound: false });

  useEffect(() => {
    let current = true;
    setState({ product: null, loading: true, error: null, notFound: false });
    api.getProduct(id)
      .then((product) => {
        if (current) setState({ product, loading: false, error: null, notFound: !product });
      })
      .catch((error) => {
        if (current) setState({ product: null, loading: false, error, notFound: false });
      });
    return () => { current = false; };
  }, [api, id]);

  return state;
}

import { useCallback, useEffect, useState } from 'react';

/** Run `load` when `key` changes: { data, loading, error, retry }. Late answers are ignored. */
export default function useLoad(load, key) {
  const [state, setState] = useState({ data: undefined, loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setState({ data: undefined, loading: true, error: null });
    load()
      .then((data) => { if (current) setState({ data, loading: false, error: null }); })
      .catch((error) => { if (current) setState({ data: undefined, loading: false, error }); });
    return () => { current = false; };
    // `load` is a new function each render; `key` says when its answer would differ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}

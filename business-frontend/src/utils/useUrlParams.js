import { useEffect, useRef } from 'react';
import { useInRouterContext, useLocation } from 'react-router-dom';

/**
 * Lets a page open at what its address says (`?tab=`, `?q=`), also when the link is followed while the page
 * is already open. Does nothing outside a router.
 */
export default function useUrlParams(apply) {
  const inRouter = useInRouterContext();
  // A component never moves in or out of a router, so the hooks run in the same order every time.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const location = inRouter ? useLocation() : null;
  const latest = useRef(apply);
  latest.current = apply;
  const search = location?.search || '';
  const key = location?.key || '';
  useEffect(() => {
    if (search) latest.current(new URLSearchParams(search));
  }, [search, key]);
}

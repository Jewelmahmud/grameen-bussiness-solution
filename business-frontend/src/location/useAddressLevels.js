import { useEffect, useRef, useState } from 'react';
import { fetchCountries, fetchChildren, sortByName } from './locationApi';

const LEVELS = 5; // division, district, upazila, union, ward
const blank = (value) => Array.from({ length: LEVELS }, () => value);
const setAt = (list, index, value) => list.map((v, i) => (i === index ? value : v));

/**
 * Cascading address lists from the auth server.
 *   countryCode : selected country ('' = none)
 *   parentIds   : selected id of levels 1..4 ('' = none), used to load levels 2..5
 * Returns the countries, the option list of each of the 5 levels, and per-level
 * loading / loaded flags plus an error message when a request failed.
 * Only a level whose parent changed is reloaded.
 */
export default function useAddressLevels({ countryCode, parentIds }) {
  const [countries, setCountries] = useState([]);
  const [options, setOptions] = useState(blank([]));
  const [loading, setLoading] = useState(blank(false));
  const [loaded, setLoaded] = useState(blank(false));
  const [error, setError] = useState('');
  // what each level was last asked for ("BD|1"), so an old answer never overwrites a newer choice
  const asked = useRef(blank(null));
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    fetchCountries()
      .then((rows) => { if (mounted.current) setCountries(rows); })
      .catch(() => { if (mounted.current) setError('দেশের তালিকা লোড করা যায়নি।'); });
    return () => { mounted.current = false; };
  }, []);

  const key = `${countryCode}|${parentIds.join(',')}`;
  useEffect(() => {
    const parents = ['', ...parentIds];
    const wanted = parents.map((p, level) => Boolean(countryCode) && (level === 0 || p !== ''));
    const ask = parents.map((p, level) => (wanted[level] ? `${countryCode}|${p}` : null));
    const fetching = ask.map((k, level) => k !== null && asked.current[level] !== k);

    asked.current = ask;
    setOptions((prev) => prev.map((list, level) => (wanted[level] ? list : [])));
    setLoaded((prev) => prev.map((v, level) => (wanted[level] ? v : false)));
    setLoading((prev) => prev.map((v, level) => (fetching[level] ? true : wanted[level] && v)));
    // a level that has to be loaded again starts empty, so the old parent's rows never show
    setOptions((prev) => prev.map((list, level) => (fetching[level] ? [] : list)));
    setLoaded((prev) => prev.map((v, level) => (fetching[level] ? false : v)));
    if (fetching.some(Boolean)) setError('');

    fetching.forEach((go, level) => {
      if (!go) return;
      const mine = ask[level];
      const current = () => mounted.current && asked.current[level] === mine;
      fetchChildren({ countryCode, parentId: parents[level] })
        .then((rows) => {
          if (!current()) return;
          setOptions((prev) => setAt(prev, level, sortByName(rows)));
          setLoaded((prev) => setAt(prev, level, true));
        })
        .catch(() => {
          if (!current()) return;
          setOptions((prev) => setAt(prev, level, []));
          setError('ঠিকানার তালিকা লোড করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।');
        })
        .finally(() => {
          if (current()) setLoading((prev) => setAt(prev, level, false));
        });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { countries, options, loading, loaded, error };
}

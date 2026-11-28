/**
 * Address data (country, division, district, upazila, union, ward) from the GiLab auth server's
 * public endpoints. No login is needed, so nothing here sends a token.
 *   GET /locations/countries
 *   GET /locations?countryCode=BD&parentId=   (empty parentId = top level)
 *   GET /locations?countryCode=BD&parentId=1  (children of location 1)
 */
import axios from 'axios';
import { getAuthApiBaseUrl } from '../config/api';

const LIMIT = 1000;

export const addressBaseUrl = () => getAuthApiBaseUrl();

export async function fetchCountries() {
  const res = await axios.get(`${addressBaseUrl()}/locations/countries`);
  return res.data?.data ?? [];
}

/** Children of `parentId` (top level when it is empty). Collects every page. Throws on failure. */
export async function fetchChildren({ countryCode, parentId = '' }) {
  const rows = [];
  let page = 1;
  let totalPages = 1;
  do {
    const params = { countryCode, parentId, limit: LIMIT };
    if (page > 1) params.page = page;
    // eslint-disable-next-line no-await-in-loop
    const res = await axios.get(`${addressBaseUrl()}/locations`, { params });
    rows.push(...(res.data?.data ?? []));
    totalPages = Number(res.data?.meta?.totalPages) || 1;
    page += 1;
  } while (page <= totalPages);
  return rows;
}

export const sortByName = (rows) =>
  [...rows].sort((a, b) => String(a.name_en || '').localeCompare(String(b.name_en || '')));

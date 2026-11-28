import axios from 'axios';
import { getApiBaseUrl } from '../config/api';

/** Public industry taxonomy catalog (groups -> sub-industries -> business types + capability packs). */
export async function fetchIndustries(http = axios, apiBase = getApiBaseUrl()) {
  const { data } = await http.get(`${apiBase}/industries`);
  return data?.data || { groups: [], packs: {} };
}

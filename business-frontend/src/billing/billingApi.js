import axios from 'axios';
import { getApiBaseUrl } from '../config/api';

/**
 * Subscription lifecycle API client (current status, prorated quotes, free trials,
 * credit-covered plan switches, and subscription invoices).
 */
export function createBillingApi(http, getToken) {
  const auth = () => {
    const token = getToken();
    return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
  };

  return {
    async getCurrent() {
      const { data } = await http.get('/subscription/current', auth());
      return data.data;
    },
    async getQuote(planCode, period = 'monthly') {
      const params = new URLSearchParams({ planCode, period });
      const { data } = await http.get(`/subscription/quote?${params.toString()}`, auth());
      return data.data;
    },
    async startTrial(planCode) {
      const { data } = await http.post('/subscription/trial', { planCode }, auth());
      return data.data;
    },
    async switchPlan(planId, period = 'monthly') {
      const { data } = await http.post('/subscription/upgrade', { planId, period }, auth());
      return data.data;
    },
    async listInvoices(limit = 50) {
      const { data } = await http.get(`/subscription/invoices?limit=${encodeURIComponent(limit)}`, auth());
      return data.data?.items || [];
    },
  };
}

export const billingApi = createBillingApi(
  {
    get: (path, config) => axios.get(`${getApiBaseUrl()}${path}`, config),
    post: (path, body, config) => axios.post(`${getApiBaseUrl()}${path}`, body, config),
  },
  () => localStorage.getItem('accessToken'),
);

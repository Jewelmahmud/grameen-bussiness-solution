import axios from 'axios';
import { getApiBaseUrl } from '../config/api';

/**
 * Subscription payments (SSLCommerz) on the Grameen Business API.
 * The server decides the price from the plan and period; the browser only names them.
 */
export function createPaymentService(http, getToken) {
  const auth = () => ({ headers: { Authorization: `Bearer ${getToken()}` } });
  return {
    /** @returns {Promise<{paymentUrl: string, tranId: string}>} */
    async initiate(planCode, period) {
      const { data } = await http.post('/payment/initiate', { planCode, period }, auth());
      return data.data;
    },
    /** Status of the caller's own payment. @returns {Promise<{tranId, status, planCode, billingPeriod}>} */
    async status(tranId) {
      const { data } = await http.get(`/payment/success?tran_id=${encodeURIComponent(tranId)}`, auth());
      return data.data;
    },
  };
}

export const paymentService = createPaymentService(
  {
    get: (path, config) => axios.get(`${getApiBaseUrl()}${path}`, config),
    post: (path, body, config) => axios.post(`${getApiBaseUrl()}${path}`, body, config),
  },
  () => localStorage.getItem('accessToken'),
);

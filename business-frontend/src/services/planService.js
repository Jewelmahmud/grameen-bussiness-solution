import axios from 'axios';
import { getApiBaseUrl } from '../config/api';
import { getStoredBusinessId } from '../business/businessData';

/** Plans (public) and the signed-in tenant's entitlements from the Grameen Business API. */
export function createPlanService(http, getToken, getBusinessId = () => null) {
  return {
    async fetchPlans(businessTypeUuid) {
      const { data } = businessTypeUuid
        ? await http.get('/plans', { params: { business_type_uuid: businessTypeUuid } })
        : await http.get('/plans');
      return data.data || [];
    },
    async fetchEntitlements(businessId) {
      const token = getToken();
      if (!token) return null;
      const activeId = businessId || (typeof getBusinessId === 'function' ? getBusinessId() : null);
      const headers = { Authorization: `Bearer ${token}` };
      if (activeId) headers['X-Business-Id'] = activeId;
      const { data } = await http.get('/me/entitlements', { headers });
      return data.data || null;
    },
  };
}

export const planService = createPlanService(
  {
    get: (path, config) => axios.get(`${getApiBaseUrl()}${path}`, config),
  },
  () => localStorage.getItem('accessToken'),
  () => getStoredBusinessId(),
);

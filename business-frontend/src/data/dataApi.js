import axios from 'axios';
import { getApiBaseUrl } from '../config/api';

function triggerDownload(content, filename, mimeType) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

export function createDataApi(http, getToken, getBusinessId) {
  const buildHeaders = (extra = {}) => {
    const headers = { ...extra };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const businessId = getBusinessId();
    if (businessId) headers['X-Business-Id'] = businessId;
    return headers;
  };

  const runImport = async (endpoint, { csvText, file, dryRun = false } = {}) => {
    if (file) {
      const form = new FormData();
      form.append('file', file);
      form.append('dryRun', String(Boolean(dryRun)));
      const { data } = await http.post(endpoint, form, {
        headers: buildHeaders({ 'Content-Type': 'multipart/form-data' }),
      });
      return data.data;
    }
    const { data } = await http.post(
      endpoint,
      { csvText, dryRun: Boolean(dryRun) },
      { headers: buildHeaders() },
    );
    return data.data;
  };

  return {
    importProducts: (opts) => runImport('/data/import/products', opts),
    importCustomers: (opts) => runImport('/data/import/customers', opts),
    importOpeningStock: (opts) => runImport('/data/import/opening-stock', opts),

    async exportJson() {
      const { data } = await http.get('/data/export?format=json', {
        headers: buildHeaders(),
      });
      const jsonText = JSON.stringify(data.data, null, 2);
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerDownload(jsonText, `business-backup-${dateStr}.json`, 'application/json;charset=utf-8;');
      return data.data;
    },

    async exportCsv(entity = 'products') {
      const { data } = await http.get(`/data/export?format=csv&entity=${encodeURIComponent(entity)}`, {
        headers: buildHeaders(),
        responseType: 'text',
      });
      triggerDownload(data, `${entity}-export.csv`, 'text/csv;charset=utf-8;');
      return true;
    },
  };
}

export const dataApi = createDataApi(
  {
    get: (path, config) => axios.get(`${getApiBaseUrl()}${path}`, config),
    post: (path, body, config) => axios.post(`${getApiBaseUrl()}${path}`, body, config),
  },
  () => localStorage.getItem('accessToken'),
  () => localStorage.getItem('business_uuid'),
);

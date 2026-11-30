import axios from 'axios';
import { getApiBaseUrl } from '../config/api';
import { buildBusinessHeader } from '../business/businessData';

const getHeaders = () => {
  const token = localStorage.getItem('accessToken');
  const lang = (localStorage.getItem('preferredLanguage') || 'bn').slice(0, 2);
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'Accept-Language': lang === 'en' ? 'en' : 'bn',
    ...buildBusinessHeader(),
  };
};

const getTenantParams = () => ({
  tenant_uuid: localStorage.getItem('tenant_uuid'),
  business_uuid: localStorage.getItem('business_uuid'),
  business_type_uuid: localStorage.getItem('business_type_uuid'),
});

const extractData = (response) => {
  const d = response.data;
  if (Array.isArray(d)) return d;
  if (d?.data) return d.data;
  if (d?.success && d?.results) return d.results;
  return d;
};

const BASE = () => getApiBaseUrl();

// ── Catalog ──────────────────────────────────────────────────────────────────

export const catalogApi = {
  // Products
  listProducts: (params = {}) =>
    axios.get(`${BASE()}/catalog/products`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getProduct: (productUuid) =>
    axios.get(`${BASE()}/catalog/products/${productUuid}`, {
      headers: getHeaders(),
    }).then(extractData),

  createProduct: (data) =>
    axios.post(`${BASE()}/catalog/products`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  updateProduct: (productUuid, data) =>
    axios.put(`${BASE()}/catalog/products/${productUuid}`, data, {
      headers: getHeaders(),
    }).then(extractData),

  deleteProduct: (productUuid) =>
    axios.delete(`${BASE()}/catalog/products/${productUuid}`, {
      headers: getHeaders(),
    }).then(extractData),

  // Categories
  listCategories: () =>
    axios.get(`${BASE()}/catalog/categories`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  createCategory: (data) =>
    axios.post(`${BASE()}/catalog/categories`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  updateCategory: (categoryUuid, data) =>
    axios.put(`${BASE()}/catalog/categories/${categoryUuid}`, data, {
      headers: getHeaders(),
    }).then(extractData),

  deleteCategory: (categoryUuid) =>
    axios.delete(`${BASE()}/catalog/categories/${categoryUuid}`, {
      headers: getHeaders(),
    }).then(extractData),

  // Brands
  listBrands: () =>
    axios.get(`${BASE()}/catalog/brands`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  createBrand: (data) =>
    axios.post(`${BASE()}/catalog/brands`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  updateBrand: (brandUuid, data) =>
    axios.put(`${BASE()}/catalog/brands/${brandUuid}`, data, {
      headers: getHeaders(),
    }).then(extractData),

  deleteBrand: (brandUuid) =>
    axios.delete(`${BASE()}/catalog/brands/${brandUuid}`, {
      headers: getHeaders(),
    }).then(extractData),

  // Units
  listUnits: () => {
    const { tenant_uuid, business_type_uuid } = getTenantParams();
    return axios.get(`${BASE()}/catalog/units`, {
      headers: getHeaders(),
      params: { tenant_uuid, business_type_uuid },
    }).then(extractData);
  },

  createUnit: (data) => {
    const { tenant_uuid, business_type_uuid } = getTenantParams();
    return axios.post(`${BASE()}/catalog/units`, { tenant_uuid, business_type_uuid, ...data }, {
      headers: getHeaders(),
    }).then(extractData);
  },

  updateUnit: (unitUuid, data) =>
    axios.put(`${BASE()}/catalog/units/${unitUuid}`, data, {
      headers: getHeaders(),
    }).then(extractData),

  deleteUnit: (unitUuid) =>
    axios.delete(`${BASE()}/catalog/units/${unitUuid}`, {
      headers: getHeaders(),
    }).then(extractData),

  // Product variants
  listVariants: (productUuid) =>
    axios.get(`${BASE()}/catalog/products/${productUuid}/variants`, {
      headers: getHeaders(),
    }).then(extractData),

  createVariant: (productUuid, data) =>
    axios.post(`${BASE()}/catalog/products/${productUuid}/variants`, data, {
      headers: getHeaders(),
    }).then(extractData),

  updateVariant: (productUuid, variantUuid, data) =>
    axios.put(`${BASE()}/catalog/products/${productUuid}/variants/${variantUuid}`, data, {
      headers: getHeaders(),
    }).then(extractData),

  deleteVariant: (productUuid, variantUuid) =>
    axios.delete(`${BASE()}/catalog/products/${productUuid}/variants/${variantUuid}`, {
      headers: getHeaders(),
    }).then(extractData),

  // Variation Templates (system-defined per business type)
  listVariationTemplates: (businessTypeUuid) =>
    axios.get(`${BASE()}/catalog/variation-templates`, {
      headers: getHeaders(),
      params: { business_type_uuid: businessTypeUuid },
    }).then(extractData),
};

// ── Warranty ─────────────────────────────────────────────────────────────────

export const warrantyApi = {
  lookup: (q) =>
    axios.get(`${BASE()}/warranty/lookup`, { headers: getHeaders(), params: { q } }).then(extractData),

  list: (params = {}) =>
    axios.get(`${BASE()}/warranty`, { headers: getHeaders(), params }).then(extractData),

  get: (warrantyUuid) =>
    axios.get(`${BASE()}/warranty/${warrantyUuid}`, { headers: getHeaders() }).then(extractData),

  createClaim: (warrantyUuid, body) =>
    axios.post(`${BASE()}/warranty/${warrantyUuid}/claims`, body, { headers: getHeaders() }).then(extractData),

  listClaims: (params = {}) =>
    axios.get(`${BASE()}/warranty/claims`, { headers: getHeaders(), params }).then(extractData),

  updateClaim: (claimUuid, body) =>
    axios.patch(`${BASE()}/warranty/claims/${claimUuid}`, body, { headers: getHeaders() }).then(extractData),

  listJobs: (params = {}) =>
    axios.get(`${BASE()}/warranty/jobs`, { headers: getHeaders(), params }).then(extractData),

  getJob: (jobUuid) =>
    axios.get(`${BASE()}/warranty/jobs/${jobUuid}`, { headers: getHeaders() }).then(extractData),

  createJob: (body) =>
    axios.post(`${BASE()}/warranty/jobs`, body, { headers: getHeaders() }).then(extractData),

  updateJob: (jobUuid, body) =>
    axios.patch(`${BASE()}/warranty/jobs/${jobUuid}`, body, { headers: getHeaders() }).then(extractData),
};

// ── Inventory ────────────────────────────────────────────────────────────────

export const inventoryApi = {
  listStock: (params = {}) =>
    axios.get(`${BASE()}/inventory/stock`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getProductStock: (productUuid) =>
    axios.get(`${BASE()}/inventory/stock/${productUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  listWarehouses: () =>
    axios.get(`${BASE()}/inventory/warehouses`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  createAdjustment: (data) =>
    axios.post(`${BASE()}/inventory/adjustments`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  listAdjustments: (params = {}) =>
    axios.get(`${BASE()}/inventory/adjustments`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  applyAdjustment: (adjustmentUuid) =>
    axios.post(`${BASE()}/inventory/adjustments/${adjustmentUuid}/apply`, { ...getTenantParams() }, {
      headers: getHeaders(),
    }).then(extractData),

  listTransfers: (params = {}) =>
    axios.get(`${BASE()}/inventory/transfers`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createTransfer: (data) =>
    axios.post(`${BASE()}/inventory/transfers`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  listLowStockAlerts: (params = {}) =>
    axios.get(`${BASE()}/inventory/alerts/low-stock`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getDeadStockReport: (params = {}) =>
    axios.get(`${BASE()}/inventory/reports/dead-stock`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getValuation: (params = {}) =>
    axios.get(`${BASE()}/inventory/reports/valuation`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),
};

export const batchApi = {
  listBatches: (params = {}) =>
    axios.get(`${BASE()}/inventory/batches`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  addBatch: (data) =>
    axios.post(`${BASE()}/inventory/batches`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  updateBatch: (productUuid, batchId, data) =>
    axios.put(`${BASE()}/inventory/batches/${productUuid}/${batchId}`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  writeOffBatch: (productUuid, batchId, data = {}) =>
    axios.post(`${BASE()}/inventory/batches/${productUuid}/${batchId}/write-off`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),
};

// ── Sales ────────────────────────────────────────────────────────────────────

export const salesApi = {
  listSales: (params = {}) =>
    axios.get(`${BASE()}/sales`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createSale: (data) =>
    axios.post(`${BASE()}/sales`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  createPosSale: (data) =>
    axios.post(`${BASE()}/sales/pos`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getSale: (orderUuid) =>
    axios.get(`${BASE()}/sales/${orderUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  listSalesOrders: (params = {}) =>
    axios.get(`${BASE()}/sales/orders`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getSalesOrder: (orderUuid) =>
    axios.get(`${BASE()}/sales/orders/${orderUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  createSalesOrder: (data) =>
    axios.post(`${BASE()}/sales/orders`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  deliverSalesOrder: (orderUuid, data) =>
    axios.post(`${BASE()}/sales/orders/${orderUuid}/deliveries`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  cancelSalesOrder: (orderUuid) =>
    axios.post(`${BASE()}/sales/orders/${orderUuid}/cancel`, getTenantParams(), {
      headers: getHeaders(),
    }).then(extractData),

  quotationToOrder: (orderUuid) =>
    axios.post(`${BASE()}/sales/quotations/${orderUuid}/to-order`, getTenantParams(), {
      headers: getHeaders(),
    }).then(extractData),

  listSalespeople: () =>
    axios.get(`${BASE()}/sales/salespeople`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  listQuotations: (params = {}) =>
    axios.get(`${BASE()}/sales/quotations`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createQuotation: (data) =>
    axios.post(`${BASE()}/sales/quotations`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  convertQuotation: (orderUuid, data = {}) =>
    axios.post(`${BASE()}/sales/quotations/${orderUuid}/convert`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getDeliveryChallan: (orderUuid) =>
    axios.get(`${BASE()}/sales/${orderUuid}/challan`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  listProformas: (params = {}) =>
    axios.get(`${BASE()}/sales/proformas`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createProforma: (data) =>
    axios.post(`${BASE()}/sales/proformas`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  listDeliveries: (orderUuid) =>
    axios.get(`${BASE()}/sales/${orderUuid}/deliveries`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  createPartialDelivery: (orderUuid, data) =>
    axios.post(`${BASE()}/sales/${orderUuid}/deliveries`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),
};

// ── Web POS ──────────────────────────────────────────────────────────────────

export const posApi = {
  // Products with current stock (GET /pos/products)
  listPosProducts: (params = {}) =>
    axios.get(`${BASE()}/pos/products`, {
      headers: getHeaders(),
      params: { limit: 500, ...params },
    }).then(extractData),

  // Saves the sale and deducts stock in one transaction (POST /sales/pos)
  createPosSale: (data) => salesApi.createPosSale(data),

  getCurrentSession: () =>
    axios.get(`${BASE()}/pos/sessions/current`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then((res) => {
      const data = extractData(res);
      return data && data.session_uuid ? data : null;
    }),

  listSessions: (params = {}) =>
    axios.get(`${BASE()}/pos/sessions`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  openSession: (data = {}) =>
    axios.post(`${BASE()}/pos/sessions/open`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getZReport: (sessionUuid) =>
    axios.get(`${BASE()}/pos/sessions/${sessionUuid}/z-report`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  closeSession: (sessionUuid, data = {}) =>
    axios.post(`${BASE()}/pos/sessions/${sessionUuid}/close`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),
};

// ── Sales returns ────────────────────────────────────────────────────────────

export const returnsApi = {
  listReturns: (params = {}) =>
    axios.get(`${BASE()}/sales/returns`, { headers: getHeaders(), params }).then(extractData),
  createReturn: (data) =>
    axios.post(`${BASE()}/sales/returns`, data, { headers: getHeaders() }).then(extractData),
  approveReturn: (returnUuid) =>
    axios.patch(`${BASE()}/sales/returns/${returnUuid}/approve`, {}, { headers: getHeaders() }).then(extractData),
  rejectReturn: (returnUuid) =>
    axios.patch(`${BASE()}/sales/returns/${returnUuid}/reject`, {}, { headers: getHeaders() }).then(extractData),
  // Recent sales and one sale with its items, to start a return from
  listSales: (params = {}) =>
    axios.get(`${BASE()}/sales`, { headers: getHeaders(), params }).then(extractData),
  getSale: (orderUuid) =>
    axios.get(`${BASE()}/pos/sales/${orderUuid}`, { headers: getHeaders() }).then(extractData),
};

// ── Purchasing ───────────────────────────────────────────────────────────────

export const purchasingApi = {
  listSuppliers: (params = {}) =>
    axios.get(`${BASE()}/purchasing/suppliers`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createSupplier: (data) =>
    axios.post(`${BASE()}/purchasing/suppliers`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  updateSupplier: (supplierUuid, data) =>
    axios.put(`${BASE()}/purchasing/suppliers/${supplierUuid}`, data, {
      headers: getHeaders(),
    }).then(extractData),

  deleteSupplier: (supplierUuid) =>
    axios.delete(`${BASE()}/purchasing/suppliers/${supplierUuid}`, {
      headers: getHeaders(),
    }).then(extractData),

  listPurchaseOrders: (params = {}) =>
    axios.get(`${BASE()}/purchasing/purchase-orders`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createPurchaseOrder: (data) =>
    axios.post(`${BASE()}/purchasing/purchase-orders`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getPurchaseOrder: (poUuid) =>
    axios.get(`${BASE()}/purchasing/purchase-orders/${poUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  receiveGoods: (poUuid, data) =>
    axios.post(`${BASE()}/purchasing/purchase-orders/${poUuid}/receive`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  listPurchasePayments: (poUuid) =>
    axios.get(`${BASE()}/purchasing/purchase-orders/${poUuid}/payments`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  payPurchaseOrder: (poUuid, data) =>
    axios.post(`${BASE()}/purchasing/purchase-orders/${poUuid}/payments`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  // requisitions (requests to buy) and goods received notes
  listRequisitions: (params = {}) =>
    axios.get(`${BASE()}/purchasing/requisitions`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getRequisition: (requisitionUuid) =>
    axios.get(`${BASE()}/purchasing/requisitions/${requisitionUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  createRequisition: (data) =>
    axios.post(`${BASE()}/purchasing/requisitions`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  decideRequisition: (requisitionUuid, action, data = {}) =>
    axios.post(`${BASE()}/purchasing/requisitions/${requisitionUuid}/${action}`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  convertRequisition: (requisitionUuid, data) =>
    axios.post(`${BASE()}/purchasing/requisitions/${requisitionUuid}/convert`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  listGoodsReceipts: (params = {}) =>
    axios.get(`${BASE()}/purchasing/goods-receipts`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getGoodsReceipt: (grnUuid) =>
    axios.get(`${BASE()}/purchasing/goods-receipts/${grnUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  listPurchaseReturns: (params = {}) =>
    axios.get(`${BASE()}/purchasing/purchase-returns`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getSupplierBalances: (params = {}) =>
    axios.get(`${BASE()}/purchasing/suppliers/balances`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getSupplierStatement: (supplierUuid, params = {}) =>
    axios.get(`${BASE()}/purchasing/suppliers/${supplierUuid}/statement`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getSupplierAdvances: (supplierUuid) =>
    axios.get(`${BASE()}/purchasing/suppliers/${supplierUuid}/advances`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  paySupplierAdvance: (supplierUuid, data) =>
    axios.post(`${BASE()}/purchasing/suppliers/${supplierUuid}/advances`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  applyAdvance: (poUuid, data) =>
    axios.post(`${BASE()}/purchasing/purchase-orders/${poUuid}/apply-advance`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  createPurchaseReturn: (data) =>
    axios.post(`${BASE()}/purchasing/purchase-returns`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  updatePurchaseOrderStatus: (poUuid, data) =>
    axios.patch(`${BASE()}/purchasing/purchase-orders/${poUuid}/status`, data, {
      headers: getHeaders(),
    }).then(extractData),

  updatePurchaseOrder: (poUuid, data) =>
    axios.put(`${BASE()}/purchasing/purchase-orders/${poUuid}`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  cancelDebitNote: (debitNoteUuid) =>
    axios.post(`${BASE()}/purchasing/debit-notes/${debitNoteUuid}/cancel`, {}, { headers: getHeaders() }).then(extractData),

  listSupplierBills: (params = {}) =>
    axios.get(`${BASE()}/purchasing/bills`, { headers: getHeaders(), params }).then(extractData),

  createSupplierBill: (data) =>
    axios.post(`${BASE()}/purchasing/bills`, data, { headers: getHeaders() }).then(extractData),

  cancelSupplierBill: (billUuid) =>
    axios.post(`${BASE()}/purchasing/bills/${billUuid}/cancel`, {}, { headers: getHeaders() }).then(extractData),

  listDebitNotes: (params = {}) =>
    axios.get(`${BASE()}/purchasing/debit-notes`, { headers: getHeaders(), params }).then(extractData),

  createDebitNote: (data) =>
    axios.post(`${BASE()}/purchasing/debit-notes`, data, { headers: getHeaders() }).then(extractData),

  listLandedCosts: (poUuid) =>
    axios.get(`${BASE()}/purchasing/purchase-orders/${poUuid}/landed-costs`, { headers: getHeaders() }).then(extractData),

  addLandedCost: (poUuid, data) =>
    axios.post(`${BASE()}/purchasing/purchase-orders/${poUuid}/landed-costs`, data, { headers: getHeaders() }).then(extractData),

  getProductPriceHistory: (productUuid, params = {}) =>
    axios.get(`${BASE()}/purchasing/products/${productUuid}/price-history`, { headers: getHeaders(), params }).then(extractData),
};

// ── Customers ────────────────────────────────────────────────────────────────

export const customerApi = {
  listCustomers: (params = {}) =>
    axios.get(`${BASE()}/customers`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getCustomer: (userUuid) =>
    axios.get(`${BASE()}/customers/${userUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  createCustomer: (data) =>
    axios.post(`${BASE()}/customers`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  updateCustomer: (userUuid, data) =>
    axios.put(`${BASE()}/customers/${userUuid}`, data, {
      headers: getHeaders(),
    }).then(extractData),
};

// ── HR ───────────────────────────────────────────────────────────────────────

export const hrApi = {
  listDepartments: () =>
    axios.get(`${BASE()}/hr/departments`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  createDepartment: (data) =>
    axios.post(`${BASE()}/hr/departments`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  listEmployees: (params = {}) =>
    axios.get(`${BASE()}/hr/employees`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getEmployee: (employeeUuid) =>
    axios.get(`${BASE()}/hr/employees/${employeeUuid}`, {
      headers: getHeaders(),
    }).then(extractData),

  createEmployee: (data) =>
    axios.post(`${BASE()}/hr/employees`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  updateEmployee: (employeeUuid, data) =>
    axios.put(`${BASE()}/hr/employees/${employeeUuid}`, data, {
      headers: getHeaders(),
    }).then(extractData),

  deleteEmployee: (employeeUuid) =>
    axios.delete(`${BASE()}/hr/employees/${employeeUuid}`, {
      headers: getHeaders(),
    }).then(extractData),

  listAttendance: (params = {}) =>
    axios.get(`${BASE()}/hr/attendance`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  markAttendance: (data) =>
    axios.post(`${BASE()}/hr/attendance`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  listLeaveRequests: (params = {}) =>
    axios.get(`${BASE()}/hr/leave-requests`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createLeaveRequest: (data) =>
    axios.post(`${BASE()}/hr/leave-requests`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  updateLeaveStatus: (leaveUuid, data) =>
    axios.patch(`${BASE()}/hr/leave-requests/${leaveUuid}/action`, data, {
      headers: getHeaders(),
    }).then(extractData),

  listPayrollRuns: (params = {}) =>
    axios.get(`${BASE()}/hr/payroll`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  processPayroll: (data) =>
    axios.post(`${BASE()}/hr/payroll/process`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getPayrollRun: (runUuid) =>
    axios.get(`${BASE()}/hr/payroll/${runUuid}`, {
      headers: getHeaders(),
    }).then(extractData),

  /** The employees' lines come with the run. */
  getPayrollItems: (runUuid) =>
    hrApi.getPayrollRun(runUuid).then((run) => run?.items || []),
};

// ── Reports ──────────────────────────────────────────────────────────────────

export const reportApi = {
  getDashboard: (params = {}) =>
    axios.get(`${BASE()}/reports/dashboard`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getProfitAndLoss: (startDate, endDate) =>
    axios.get(`${BASE()}/reports/profit-loss`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), start_date: startDate, end_date: endDate },
    }).then(extractData),

  getBalanceSheet: (asOfDate) =>
    axios.get(`${BASE()}/reports/balance-sheet`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), as_of_date: asOfDate },
    }).then(extractData),

  getSalesReport: (startDate, endDate, groupBy = 'day') =>
    axios.get(`${BASE()}/reports/sales`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), start_date: startDate, end_date: endDate, group_by: groupBy },
    }).then(extractData),

  getInventoryValuation: () =>
    axios.get(`${BASE()}/reports/inventory-valuation`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  getDashboardCharts: (days = 7) =>
    axios.get(`${BASE()}/reports/dashboard-charts`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), days },
    }).then(extractData),

  getBusinessAnalysis: (startDate, endDate) =>
    axios.get(`${BASE()}/reports/analysis`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), start_date: startDate, end_date: endDate },
    }).then(extractData),

  getVatSummary: (startDate, endDate) =>
    axios.get(`${BASE()}/reports/vat/summary`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), start_date: startDate, end_date: endDate },
    }).then(extractData),

  getMushak63: (orderUuid) =>
    axios.get(`${BASE()}/reports/vat/mushak-63/${orderUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  listTds: (params = {}) =>
    axios.get(`${BASE()}/reports/tds`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createTds: (data) =>
    axios.post(`${BASE()}/reports/tds`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  markTdsDeposited: (tdsUuid, data) =>
    axios.patch(`${BASE()}/reports/tds/${tdsUuid}/deposit`, data, {
      headers: getHeaders(),
    }).then(extractData),

  getProfitabilityReport: (startDate, endDate) =>
    axios.get(`${BASE()}/reports/profitability`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), start_date: startDate, end_date: endDate },
    }).then(extractData),

  getBranchReport: (startDate, endDate) =>
    axios.get(`${BASE()}/reports/branches`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), start_date: startDate, end_date: endDate },
    }).then(extractData),

  globalSearch: (q) =>
    axios.get(`${BASE()}/reports/search`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), q },
    }).then(extractData),
};

// ── Finance / Halkhata ───────────────────────────────────────────────────────

export const financeApi = {
  getReminderPreview: (params = {}) =>
    axios.get(`${BASE()}/finance/halkhata/reminders`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  sendReminders: (data) =>
    axios.post(`${BASE()}/finance/halkhata/reminders`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getReminderLog: () =>
    axios.get(`${BASE()}/finance/halkhata/reminders/log`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  listHalkhataEvents: (params = {}) =>
    axios.get(`${BASE()}/finance/halkhata/events`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getHalkhataEvent: (eventUuid) =>
    axios.get(`${BASE()}/finance/halkhata/events/${eventUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  createHalkhataEvent: (data) =>
    axios.post(`${BASE()}/finance/halkhata/events`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  updateHalkhataEvent: (eventUuid, data) =>
    axios.put(`${BASE()}/finance/halkhata/events/${eventUuid}`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  inviteToHalkhata: (eventUuid, data) =>
    axios.post(`${BASE()}/finance/halkhata/events/${eventUuid}/invitations`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  sendHalkhataSms: (eventUuid, data = {}) =>
    axios.post(`${BASE()}/finance/halkhata/events/${eventUuid}/send-sms`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  attendHalkhata: (invitationUuid, data) =>
    axios.post(`${BASE()}/finance/halkhata/invitations/${invitationUuid}/attend`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getHalkhataSettings: () =>
    axios.get(`${BASE()}/finance/halkhata/settings`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  saveHalkhataSettings: (data) =>
    axios.put(`${BASE()}/finance/halkhata/settings`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getOpeningDues: () =>
    axios.get(`${BASE()}/finance/halkhata/opening-dues`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  postOpeningDues: (data = {}) =>
    axios.post(`${BASE()}/finance/halkhata/opening-dues/post`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  listHalkhata: (params = {}) =>
    axios.get(`${BASE()}/finance/halkhata`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  collectDue: (data) =>
    axios.post(`${BASE()}/finance/halkhata/payment`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  writeOffDue: (data) =>
    axios.post(`${BASE()}/finance/halkhata/writeoff`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getDueStatement: (customerUuid, params = {}) =>
    axios.get(`${BASE()}/finance/halkhata/customers/${customerUuid}/statement`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getReceivableAgeing: (params = {}) =>
    axios.get(`${BASE()}/finance/halkhata/ageing`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  listExpenses: (params = {}) =>
    axios.get(`${BASE()}/finance/expenses`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createExpense: (data) =>
    axios.post(`${BASE()}/finance/expenses`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  updateExpense: (expenseUuid, data) =>
    axios.put(`${BASE()}/finance/expenses/${expenseUuid}`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  deleteExpense: (expenseUuid) =>
    axios.delete(`${BASE()}/finance/expenses/${expenseUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  listExpenseCategories: (params = {}) =>
    axios.get(`${BASE()}/finance/expense-categories`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createExpenseCategory: (data) =>
    axios.post(`${BASE()}/finance/expense-categories`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getCashBook: (params = {}) =>
    axios.get(`${BASE()}/finance/cash-book`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  // ── Accounting: chart of accounts, journal, ledger reports ──

  listAccounts: (params = {}) =>
    axios.get(`${BASE()}/finance/accounts`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createAccount: (data) =>
    axios.post(`${BASE()}/finance/accounts`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  seedDefaultAccounts: () =>
    axios.post(`${BASE()}/finance/accounts/defaults`, { ...getTenantParams() }, {
      headers: getHeaders(),
    }).then(extractData),

  setOpeningBalance: (accountUuid, amount) =>
    axios.put(`${BASE()}/finance/accounts/${accountUuid}/opening-balance`, { ...getTenantParams(), amount }, {
      headers: getHeaders(),
    }).then(extractData),

  listJournalEntries: (params = {}) =>
    axios.get(`${BASE()}/finance/journal-entries`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getJournalEntry: (entryUuid) =>
    axios.get(`${BASE()}/finance/journal-entries/${entryUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  createJournalEntry: (data) =>
    axios.post(`${BASE()}/finance/journal-entries`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  postJournalEntry: (entryUuid) =>
    axios.post(`${BASE()}/finance/journal-entries/${entryUuid}/post`, { ...getTenantParams() }, {
      headers: getHeaders(),
    }).then(extractData),

  cancelJournalEntry: (entryUuid) =>
    axios.post(`${BASE()}/finance/journal-entries/${entryUuid}/cancel`, { ...getTenantParams() }, {
      headers: getHeaders(),
    }).then(extractData),

  reverseJournalEntry: (entryUuid, data = {}) =>
    axios.post(`${BASE()}/finance/journal-entries/${entryUuid}/reverse`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getTrialBalance: (params = {}) =>
    axios.get(`${BASE()}/finance/reports/trial-balance`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getLedgerProfitLoss: (params = {}) =>
    axios.get(`${BASE()}/finance/reports/profit-loss`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getLedgerBalanceSheet: (params = {}) =>
    axios.get(`${BASE()}/finance/reports/balance-sheet`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getAccountStatement: (accountUuid, params = {}) =>
    axios.get(`${BASE()}/finance/accounts/${accountUuid}/statement`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  getCashFlow: (params = {}) =>
    axios.get(`${BASE()}/finance/reports/cash-flow`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  listTransfers: (params = {}) =>
    axios.get(`${BASE()}/finance/transfers`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  createTransfer: (data) =>
    axios.post(`${BASE()}/finance/transfers`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  listFiscalPeriods: () =>
    axios.get(`${BASE()}/finance/fiscal-periods`, { headers: getHeaders() }).then(extractData),

  createFiscalPeriod: (data) =>
    axios.post(`${BASE()}/finance/fiscal-periods`, data, { headers: getHeaders() }).then(extractData),

  closeFiscalPeriod: (periodUuid, data = {}) =>
    axios.post(`${BASE()}/finance/fiscal-periods/${periodUuid}/close`, data, { headers: getHeaders() }).then(extractData),

  listBankAccounts: () =>
    axios.get(`${BASE()}/finance/bank-accounts`, { headers: getHeaders() }).then(extractData),

  createBankAccount: (data) =>
    axios.post(`${BASE()}/finance/bank-accounts`, data, { headers: getHeaders() }).then(extractData),

  getBankBook: (bankAccountUuid, params = {}) =>
    axios.get(`${BASE()}/finance/bank-accounts/${bankAccountUuid}/book`, { headers: getHeaders(), params }).then(extractData),

  reconcileBankAccount: (bankAccountUuid, data) =>
    axios.post(`${BASE()}/finance/bank-accounts/${bankAccountUuid}/reconcile`, data, { headers: getHeaders() }).then(extractData),

  listCheques: (params = {}) =>
    axios.get(`${BASE()}/finance/cheques`, { headers: getHeaders(), params }).then(extractData),

  createCheque: (data) =>
    axios.post(`${BASE()}/finance/cheques`, data, { headers: getHeaders() }).then(extractData),

  updateChequeStatus: (chequeUuid, data) =>
    axios.patch(`${BASE()}/finance/cheques/${chequeUuid}/status`, data, { headers: getHeaders() }).then(extractData),

  listPettyCash: () =>
    axios.get(`${BASE()}/finance/petty-cash`, { headers: getHeaders() }).then(extractData),

  createPettyCashVoucher: (data) =>
    axios.post(`${BASE()}/finance/petty-cash`, data, { headers: getHeaders() }).then(extractData),
};

// ── Businesses (Phase 1: separate businesses and branches) ───────────────────

export const businessApi = {
  listBusinesses: (params = {}) =>
    axios.get(`${BASE()}/businesses`, {
      headers: getHeaders(),
      params: { tenant_uuid: localStorage.getItem('tenant_uuid'), limit: 0, ...params },
    }).then(extractData),

  listBranches: () =>
    axios.get(`${BASE()}/branches`, {
      headers: getHeaders(),
    }).then(extractData),

  createBranch: (data) =>
    axios.post(`${BASE()}/branches`, data, {
      headers: getHeaders(),
    }).then(extractData),

  updateBranch: (branchUuid, data) =>
    axios.patch(`${BASE()}/branches/${branchUuid}`, data, {
      headers: getHeaders(),
    }).then(extractData),

  getOwnerSummary: (params = {}) =>
    axios.get(`${BASE()}/business/summary`, {
      headers: getHeaders(),
      params,
    }).then(extractData),
};

// -- Staff (Phase 2: local staff roles) --

export const staffApi = {
  listStaff: () =>
    axios.get(`${BASE()}/staff`, { headers: getHeaders() }).then(extractData),

  lookupStaff: (phone) =>
    axios.post(`${BASE()}/staff/lookup`, { phone }, { headers: getHeaders() }).then(extractData),

  addStaff: (data) =>
    axios.post(`${BASE()}/staff`, data, { headers: getHeaders() }).then(extractData),

  updateStaff: (memberUuid, data) =>
    axios.patch(`${BASE()}/staff/${memberUuid}`, data, { headers: getHeaders() }).then(extractData),

  removeStaff: (memberUuid) =>
    axios.delete(`${BASE()}/staff/${memberUuid}`, { headers: getHeaders() }).then(extractData),
};

// -- Settings & Active Business Profile (Phase 5 Item 10) --

export const settingsApi = {
  getTenantSettings: () =>
    axios.get(`${BASE()}/tenant/settings`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  saveTenantSettings: (data = {}) =>
    axios.patch(`${BASE()}/tenant/settings`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getBusinessProfile: () =>
    axios.get(`${BASE()}/business/profile`, {
      headers: getHeaders(),
    }).then(extractData),

  saveBusinessProfile: (data = {}) =>
    axios.put(`${BASE()}/business/profile`, data, {
      headers: getHeaders(),
    }).then(extractData),
};

// "More features": the optional modules of the active business.
export const businessFeaturesApi = {
  list: () =>
    axios.get(`${BASE()}/business-features`, { headers: getHeaders() }).then(extractData),

  setPack: (packId, enabled) =>
    axios.put(`${BASE()}/business-features/${packId}`, { enabled }, { headers: getHeaders() }).then(extractData),
};

// Per business settings: invoice prefix and texts, weekly off days, holidays, warehouse branches.
export const businessSettingsApi = {
  get: () =>
    axios.get(`${BASE()}/business-settings`, { headers: getHeaders() }).then(extractData),

  save: (data) =>
    axios.put(`${BASE()}/business-settings`, data, { headers: getHeaders() }).then(extractData),

  addHoliday: (data) =>
    axios.post(`${BASE()}/business-settings/holidays`, data, { headers: getHeaders() }).then(extractData),

  deleteHoliday: (holidayUuid) =>
    axios.delete(`${BASE()}/business-settings/holidays/${holidayUuid}`, { headers: getHeaders() }).then(extractData),

  setWarehouseBranch: (warehouseUuid, branchUuid) =>
    axios.put(`${BASE()}/business-settings/warehouses/${warehouseUuid}`, { branch_uuid: branchUuid || null }, {
      headers: getHeaders(),
    }).then(extractData),
};

// Files on records (PDF or picture, 5 MB).
export const attachmentApi = {
  list: (entityType, entityUuid) =>
    axios.get(`${BASE()}/attachments`, {
      headers: getHeaders(),
      params: { entity_type: entityType, entity_uuid: entityUuid },
    }).then(extractData),

  upload: ({ entityType, entityUuid, file }) => {
    const form = new FormData();
    form.append('entity_type', entityType);
    form.append('entity_uuid', entityUuid);
    form.append('file', file);
    // No fixed Content-Type: the browser writes the multipart boundary.
    const { 'Content-Type': _json, ...headers } = getHeaders();
    return axios.post(`${BASE()}/attachments`, form, { headers }).then(extractData);
  },

  download: (attachmentUuid) =>
    axios.get(`${BASE()}/attachments/${attachmentUuid}/file`, { headers: getHeaders(), responseType: 'blob' })
      .then((response) => response.data),

  remove: (attachmentUuid) =>
    axios.delete(`${BASE()}/attachments/${attachmentUuid}`, { headers: getHeaders() }).then(extractData),
};

// Header bell: live alerts of the active business.
export const alertApi = {
  list: () => axios.get(`${BASE()}/alerts`, { headers: getHeaders() }).then(extractData),
};

// Approval queue: staff purchase orders and stock adjustments above the owner's limit.
export const approvalApi = {
  listApprovalRequests: (params = {}) =>
    axios.get(`${BASE()}/approvals/requests`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  decideApproval: (approvalUuid, action, data = {}) =>
    axios.post(`${BASE()}/approvals/requests/${approvalUuid}/${action}`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  listApprovalRules: () =>
    axios.get(`${BASE()}/approvals/rules`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  saveApprovalRule: (kind, data) =>
    axios.put(`${BASE()}/approvals/rules/${kind}`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),
};

export const auditApi = {
  list: (params = {}) =>
    axios.get(`${BASE()}/audit-logs`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  checkDiscountOverride: (data = {}) =>
    axios.post(`${BASE()}/audit-logs/discount-check`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),
};

// -- Promotions & Customer Loyalty (Phase 7 Pack 1) --

export const promotionsApi = {
  list: (params = {}) =>
    axios.get(`${BASE()}/promotions`, {
      headers: getHeaders(),
      params: { ...getTenantParams(), ...params },
    }).then(extractData),

  create: (data = {}) =>
    axios.post(`${BASE()}/promotions`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  update: (promotionUuid, data = {}) =>
    axios.patch(`${BASE()}/promotions/${promotionUuid}`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  validate: (data = {}) =>
    axios.post(`${BASE()}/promotions/validate`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getLoyaltySettings: () =>
    axios.get(`${BASE()}/promotions/loyalty/settings`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  saveLoyaltySettings: (data = {}) =>
    axios.put(`${BASE()}/promotions/loyalty/settings`, { ...getTenantParams(), ...data }, {
      headers: getHeaders(),
    }).then(extractData),

  getCustomerLoyalty: (customerUuid) =>
    axios.get(`${BASE()}/promotions/loyalty/customers/${customerUuid}`, {
      headers: getHeaders(),
      params: getTenantParams(),
    }).then(extractData),

  earnPoints: (customerUuid, data = {}) =>
    axios.post(`${BASE()}/promotions/loyalty/customers/${customerUuid}/earn`, data, {
      headers: getHeaders(),
    }).then(extractData),

  redeemPoints: (customerUuid, data = {}) =>
    axios.post(`${BASE()}/promotions/loyalty/customers/${customerUuid}/redeem`, data, {
      headers: getHeaders(),
    }).then(extractData),

  adjustPoints: (customerUuid, data = {}) =>
    axios.post(`${BASE()}/promotions/loyalty/customers/${customerUuid}/adjust`, data, {
      headers: getHeaders(),
    }).then(extractData),
};

// ── Restaurant & Kitchen Pack (Phase 7 Pack 3) ───────────────────────────────

export const restaurantApi = {
  listTables: () => axios.get(`${BASE()}/restaurant/tables`, { headers: getHeaders() }).then(extractData),
  createTable: (data) => axios.post(`${BASE()}/restaurant/tables`, data, { headers: getHeaders() }).then(extractData),
  updateTable: (tableUuid, data) => axios.patch(`${BASE()}/restaurant/tables/${tableUuid}`, data, { headers: getHeaders() }).then(extractData),
  listKots: (params = {}) => axios.get(`${BASE()}/restaurant/kots`, { headers: getHeaders(), params }).then(extractData),
  createKot: (data) => axios.post(`${BASE()}/restaurant/kots`, data, { headers: getHeaders() }).then(extractData),
  updateKotStatus: (kotUuid, data) => axios.patch(`${BASE()}/restaurant/kots/${kotUuid}/status`, data, { headers: getHeaders() }).then(extractData),
  listRecipes: () => axios.get(`${BASE()}/restaurant/recipes`, { headers: getHeaders() }).then(extractData),
  upsertRecipe: (data) => axios.post(`${BASE()}/restaurant/recipes`, data, { headers: getHeaders() }).then(extractData),
  listWastage: () => axios.get(`${BASE()}/restaurant/wastage`, { headers: getHeaders() }).then(extractData),
  logWastage: (data) => axios.post(`${BASE()}/restaurant/wastage`, data, { headers: getHeaders() }).then(extractData),
};

// ── Distribution & Dealer Pack (Phase 7 Pack 4) ──────────────────────────────

export const distributionApi = {
  listTerritories: () => axios.get(`${BASE()}/distribution/territories`, { headers: getHeaders() }).then(extractData),
  createTerritory: (data) => axios.post(`${BASE()}/distribution/territories`, data, { headers: getHeaders() }).then(extractData),
  listReps: () => axios.get(`${BASE()}/distribution/reps`, { headers: getHeaders() }).then(extractData),
  createRep: (data) => axios.post(`${BASE()}/distribution/reps`, data, { headers: getHeaders() }).then(extractData),
  listDealers: () => axios.get(`${BASE()}/distribution/dealers`, { headers: getHeaders() }).then(extractData),
  createDealer: (data) => axios.post(`${BASE()}/distribution/dealers`, data, { headers: getHeaders() }).then(extractData),
  listOrders: () => axios.get(`${BASE()}/distribution/orders`, { headers: getHeaders() }).then(extractData),
  createOrder: (data) => axios.post(`${BASE()}/distribution/orders`, data, { headers: getHeaders() }).then(extractData),
  createCollection: (data) => axios.post(`${BASE()}/distribution/collections`, data, { headers: getHeaders() }).then(extractData),
};

// ── Precious Metals / Jewellery Pack (Phase 7 Pack 5) ────────────────────────

export const jewelleryApi = {
  listRates: () => axios.get(`${BASE()}/jewellery/rates`, { headers: getHeaders() }).then(extractData),
  upsertRate: (data) => axios.post(`${BASE()}/jewellery/rates`, data, { headers: getHeaders() }).then(extractData),
  calculate: (data) => axios.post(`${BASE()}/jewellery/calculate`, data, { headers: getHeaders() }).then(extractData),
  listTransactions: () => axios.get(`${BASE()}/jewellery/transactions`, { headers: getHeaders() }).then(extractData),
  createTransaction: (data) => axios.post(`${BASE()}/jewellery/transactions`, data, { headers: getHeaders() }).then(extractData),
};

// ── Appointments & Queue Pack (Phase 7 Pack 6a) ──────────────────────────────

export const appointmentApi = {
  listBookings: (params = {}) => axios.get(`${BASE()}/appointments/bookings`, { headers: getHeaders(), params }).then(extractData),
  createBooking: (data) => axios.post(`${BASE()}/appointments/bookings`, data, { headers: getHeaders() }).then(extractData),
  updateStatus: (bookingUuid, data) => axios.patch(`${BASE()}/appointments/bookings/${bookingUuid}/status`, data, { headers: getHeaders() }).then(extractData),
};

// ── Recurring Billing Pack (Phase 7 Pack 6b) ─────────────────────────────────

export const recurringApi = {
  listPlans: () => axios.get(`${BASE()}/recurring/plans`, { headers: getHeaders() }).then(extractData),
  createPlan: (data) => axios.post(`${BASE()}/recurring/plans`, data, { headers: getHeaders() }).then(extractData),
  listSubscriptions: () => axios.get(`${BASE()}/recurring/subscriptions`, { headers: getHeaders() }).then(extractData),
  createSubscription: (data) => axios.post(`${BASE()}/recurring/subscriptions`, data, { headers: getHeaders() }).then(extractData),
  listInvoices: () => axios.get(`${BASE()}/recurring/invoices`, { headers: getHeaders() }).then(extractData),
  generateInvoice: (subscriptionUuid) => axios.post(`${BASE()}/recurring/subscriptions/${subscriptionUuid}/bill`, {}, { headers: getHeaders() }).then(extractData),
  markInvoicePaid: (invoiceUuid) => axios.patch(`${BASE()}/recurring/invoices/${invoiceUuid}/pay`, {}, { headers: getHeaders() }).then(extractData),
};

// ── Online / F-commerce Channel Pack (Phase 7 Pack 7) ────────────────────────

export const onlineChannelApi = {
  listOrders: (params = {}) => axios.get(`${BASE()}/online-channel/orders`, { headers: getHeaders(), params }).then(extractData),
  createOrder: (data) => axios.post(`${BASE()}/online-channel/orders`, data, { headers: getHeaders() }).then(extractData),
  updateStatus: (orderUuid, data) => axios.patch(`${BASE()}/online-channel/orders/${orderUuid}/status`, data, { headers: getHeaders() }).then(extractData),
  assignCourier: (orderUuid, data) => axios.patch(`${BASE()}/online-channel/orders/${orderUuid}/courier`, data, { headers: getHeaders() }).then(extractData),
};

// ── Daraz marketplace connection (paid plans, owner only) ────────────────────

export const darazApi = {
  getStatus: () => axios.get(`${BASE()}/daraz/status`, { headers: getHeaders() }).then(extractData),
  connectStart: (termsVersion) => axios.post(`${BASE()}/daraz/connect/start`, { terms_version: termsVersion }, { headers: getHeaders() }).then(extractData),
  connectComplete: (code, state) => axios.post(`${BASE()}/daraz/connect/complete`, { code, state }, { headers: getHeaders() }).then(extractData),
  updateSettings: ({ warehouse_uuid, stock_buffer }) => axios.patch(`${BASE()}/daraz/settings`, { warehouse_uuid, stock_buffer }, { headers: getHeaders() }).then(extractData),
  disconnect: () => axios.delete(`${BASE()}/daraz/connection`, { headers: getHeaders() }).then(extractData),
};

// ── Grameen Bazaar Marketplace Seller (Phase 8 S8) ───────────────────────────

export const marketplaceSellerApi = {
  getStatus: () => axios.get(`${BASE()}/marketplace-seller/status`, { headers: getHeaders() }).then(extractData),
  updateStatus: (isMarketplaceEnabled) => axios.patch(`${BASE()}/marketplace-seller/status`, { is_marketplace_enabled: Boolean(isMarketplaceEnabled) }, { headers: getHeaders() }).then(extractData),
  listProducts: (params = {}) => axios.get(`${BASE()}/marketplace-seller/products`, { headers: getHeaders(), params }).then(extractData),
  updateProductListing: (productUuid, data) => axios.patch(`${BASE()}/marketplace-seller/products/${productUuid}`, data, { headers: getHeaders() }).then(extractData),
  bulkUpdate: (data) => axios.post(`${BASE()}/marketplace-seller/products/bulk`, data, { headers: getHeaders() }).then(extractData),
  getKyc: () => axios.get(`${BASE()}/marketplace-seller/kyc`, { headers: getHeaders() }).then(extractData),
  submitKyc: (data) => axios.put(`${BASE()}/marketplace-seller/kyc`, data, { headers: getHeaders() }).then(extractData),
  listOrders: (params = {}) => axios.get(`${BASE()}/marketplace-seller/orders`, { headers: getHeaders(), params }).then(extractData),
  updateOrderFulfillment: (orderUuid, data) => axios.patch(`${BASE()}/marketplace-seller/orders/${orderUuid}/fulfillment`, data, { headers: getHeaders() }).then(extractData),
  decideOrderReturn: (orderUuid, data) => axios.post(`${BASE()}/marketplace-seller/orders/${orderUuid}/return-decision`, data, { headers: getHeaders() }).then(extractData),
  getWallet: () => axios.get(`${BASE()}/marketplace-seller/wallet`, { headers: getHeaders() }).then(extractData),
};
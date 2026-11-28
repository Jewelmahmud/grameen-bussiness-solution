/**
 * core.modules code <-> the ERP frontend module id (src/config/modules.js).
 * One copy, used by the module routes and by onboarding.
 */
const MODULE_CODE_TO_ID = Object.freeze({
  INV: 'inventory',
  SAP: 'sales',
  CRM: 'crm',
  ACP: 'accounts_payable',
  ACD: 'accounts_receivable',
  ACC: 'accounting',
  HLK: 'halkhata',
  SAL: 'purchase',
  STM: 'warehouse',
  BRM: 'branch_management',
  HRM: 'hr',
  PRL: 'payroll',
  ANT: 'reports',
});

const MODULE_ID_TO_CODE = Object.freeze(
  Object.fromEntries(Object.entries(MODULE_CODE_TO_ID).map(([code, id]) => [id, code])),
);

module.exports = { MODULE_CODE_TO_ID, MODULE_ID_TO_CODE };

/**
 * Which modules need which. Same graph as the ERP's src/config/modules.js, enforced here so a
 * client cannot switch off (or on) a module in a way that breaks another one.
 * Module ids are the frontend ids (see MODULE_CODE_TO_ID in routes/moduleRoutes.js).
 */
const DEPENDENCIES = Object.freeze({
  sales: ['inventory'],
  purchase: ['inventory'],
  warehouse: ['inventory'],
  accounts_payable: ['accounting'],
  accounts_receivable: ['accounting'],
  payroll: ['hr'],
});

const REQUIRED = Object.freeze(['inventory']);

/** @returns {{ok:true}|{ok:false, missing:string[]}} */
function checkEnable(moduleId, enabledIds) {
  const missing = (DEPENDENCIES[moduleId] || []).filter((dep) => !enabledIds.includes(dep));
  return missing.length ? { ok: false, missing } : { ok: true };
}

/** @returns {{ok:true}|{ok:false, reason:'required'}|{ok:false, reason:'dependents', dependents:string[]}} */
function checkDisable(moduleId, enabledIds) {
  if (REQUIRED.includes(moduleId)) return { ok: false, reason: 'required' };
  const dependents = enabledIds.filter((id) => (DEPENDENCIES[id] || []).includes(moduleId));
  return dependents.length ? { ok: false, reason: 'dependents', dependents } : { ok: true };
}

module.exports = { DEPENDENCIES, REQUIRED, checkEnable, checkDisable };

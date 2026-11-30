/**
 * Capability pack registry (ADR-010, ADR-013). The core never names an industry or a pack:
 * a pack plugs in here with the plan feature keys it switches on and the modules a business
 * starts with. A pack whose screens are not built yet lists no keys ("coming soon").
 *
 * Pack ids are the ids of bangladesh_erp_industry_taxonomy.json (capability_packs).
 */

// Every business has these (taxonomy universal_erp_core). The size tier still limits them.
// marketplace is core so the free Grameen Vendor plan works in every industry.
const CORE_FEATURES = Object.freeze([
  'marketplace', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports',
  'accounting', 'multi_branch', 'sms', 'custom_receipt', 'daraz',
]);

// Plan feature keys (src/plans/entitlements.js FEATURES) each pack adds.
const PACK_FEATURES = Object.freeze({
  pos_retail_operations: Object.freeze(['pos']),
  inventory_warehouse: Object.freeze(['warehouses', 'stock_transfer']),
  batch_serial_expiry: Object.freeze(['batch_expiry']),
  warranty_repair_jobs: Object.freeze(['serial_warranty']),
  hr_payroll_attendance: Object.freeze(['hr', 'payroll']),
  online_marketplace_channel: Object.freeze(['courier']),
  promotions_loyalty: Object.freeze(['promotions']),
  // Packs below are not built yet: no keys until their screens exist.
  procurement_supplier: Object.freeze([]),
  distribution_dealer: Object.freeze(['distribution']),
  manufacturing_production: Object.freeze([]),
  quality_control: Object.freeze([]),
  restaurant_kitchen: Object.freeze(['restaurant']),
  appointment_queue: Object.freeze(['appointments']),
  patient_management: Object.freeze([]),
  student_academic: Object.freeze([]),
  hotel_property_management: Object.freeze([]),
  fleet_delivery: Object.freeze([]),
  project_contract: Object.freeze([]),
  property_management: Object.freeze([]),
  rental_asset: Object.freeze([]),
  subscription_recurring_billing: Object.freeze(['recurring_billing']),
  agriculture_farm: Object.freeze([]),
  weighbridge: Object.freeze([]),
  laboratory: Object.freeze([]),
  document_compliance: Object.freeze([]),
  nonprofit_donor: Object.freeze([]),
  precious_metals: Object.freeze(['precious_metals']),
  cold_storage: Object.freeze([]),
});

// Packs an owner may switch on for a business whose type does not include them ("More features").
// Mirrored in the ERP: business-frontend/src/config/packs.js.
const OPTIONAL_PACKS = Object.freeze([
  'online_marketplace_channel', 'promotions_loyalty', 'hr_payroll_attendance',
  'distribution_dealer', 'batch_serial_expiry', 'warranty_repair_jobs',
]);

// Module ids (src/modules/moduleCodes.js) a new business starts with.
const CORE_MODULES = Object.freeze(['inventory', 'sales', 'purchase', 'crm', 'halkhata', 'reports']);

const PACK_MODULES = Object.freeze({
  distribution_dealer: Object.freeze(['accounting', 'accounts_payable', 'accounts_receivable', 'warehouse']),
  hr_payroll_attendance: Object.freeze(['hr', 'payroll']),
});

/** Feature keys the given packs add (unknown packs add nothing). */
function featuresOfPacks(packIds) {
  const out = new Set();
  (packIds || []).forEach((id) => (PACK_FEATURES[id] || []).forEach((f) => out.add(f)));
  return [...out];
}

/** Starting module ids: the core set plus what the given packs add. */
function modulesForPacks(packIds) {
  const out = new Set(CORE_MODULES);
  (packIds || []).forEach((id) => (PACK_MODULES[id] || []).forEach((m) => out.add(m)));
  return [...out];
}

module.exports = {
  CORE_FEATURES, PACK_FEATURES, OPTIONAL_PACKS, CORE_MODULES, PACK_MODULES, featuresOfPacks, modulesForPacks,
};

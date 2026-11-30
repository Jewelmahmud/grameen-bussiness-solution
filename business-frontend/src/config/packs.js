/**
 * Frontend capability pack registry (ADR-010, ADR-013).
 * Mirrors business-backend/src/plans/packs.js. Core code never checks industry names
 * directly; it asks this registry which features/packs belong to the active business.
 */

export const CORE_FEATURES = Object.freeze([
  'marketplace', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports',
  'accounting', 'multi_branch', 'sms', 'custom_receipt', 'daraz',
]);

export const PACK_FEATURES = Object.freeze({
  pos_retail_operations: Object.freeze(['pos']),
  inventory_warehouse: Object.freeze(['warehouses', 'stock_transfer']),
  batch_serial_expiry: Object.freeze(['batch_expiry']),
  warranty_repair_jobs: Object.freeze(['serial_warranty']),
  hr_payroll_attendance: Object.freeze(['hr', 'payroll']),
  online_marketplace_channel: Object.freeze(['courier']),
  procurement_supplier: Object.freeze([]),
  promotions_loyalty: Object.freeze(['promotions']),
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

/** Packs an owner may switch on or off in "More features". Mirrors OPTIONAL_PACKS of the backend. */
export const OPTIONAL_PACKS = Object.freeze([
  'online_marketplace_channel', 'promotions_loyalty', 'hr_payroll_attendance',
  'distribution_dealer', 'batch_serial_expiry', 'warranty_repair_jobs',
]);

export const PACK_META = Object.freeze({
  pos_retail_operations: Object.freeze({
    id: 'pos_retail_operations',
    nameBn: 'পিওএস ও খুচরা বিক্রয়',
    nameEn: 'POS & Retail Operations',
    comingSoon: false,
  }),
  inventory_warehouse: Object.freeze({
    id: 'inventory_warehouse',
    nameBn: 'গুদাম ও স্টক',
    nameEn: 'Inventory & Warehouse',
    comingSoon: false,
  }),
  batch_serial_expiry: Object.freeze({
    id: 'batch_serial_expiry',
    nameBn: 'ব্যাচ, সিরিয়াল ও মেয়াদ',
    nameEn: 'Batch, Serial & Expiry Tracking',
    comingSoon: false,
  }),
  manufacturing_production: Object.freeze({
    id: 'manufacturing_production',
    nameBn: 'উৎপাদন ও ফ্যাক্টরি',
    nameEn: 'Manufacturing & Production',
    comingSoon: true,
  }),
  quality_control: Object.freeze({
    id: 'quality_control',
    nameBn: 'মান নিয়ন্ত্রণ (QC)',
    nameEn: 'Quality Control (QC)',
    comingSoon: true,
  }),
  procurement_supplier: Object.freeze({
    id: 'procurement_supplier',
    nameBn: 'ক্রয় ও সরবরাহকারী',
    nameEn: 'Procurement & Supplier Management',
    comingSoon: false,
  }),
  distribution_dealer: Object.freeze({
    id: 'distribution_dealer',
    nameBn: 'ডিস্ট্রিবিউশন ও ডিলার',
    nameEn: 'Distribution & Dealer Management',
    comingSoon: false,
  }),
  restaurant_kitchen: Object.freeze({
    id: 'restaurant_kitchen',
    nameBn: 'রেস্তোরাঁ ও কিচেন',
    nameEn: 'Restaurant & Kitchen Management',
    comingSoon: false,
  }),
  appointment_queue: Object.freeze({
    id: 'appointment_queue',
    nameBn: 'অ্যাপয়েন্টমেন্ট ও সিরিয়াল',
    nameEn: 'Appointment & Queue Management',
    comingSoon: false,
  }),
  patient_management: Object.freeze({
    id: 'patient_management',
    nameBn: 'রোগী ব্যবস্থাপনা',
    nameEn: 'Patient Management',
    comingSoon: true,
  }),
  student_academic: Object.freeze({
    id: 'student_academic',
    nameBn: 'শিক্ষার্থী ও একাডেমিক',
    nameEn: 'Student & Academic Management',
    comingSoon: true,
  }),
  hotel_property_management: Object.freeze({
    id: 'hotel_property_management',
    nameBn: 'হোটেল রুম ও বুকিং',
    nameEn: 'Hotel Property Management',
    comingSoon: true,
  }),
  fleet_delivery: Object.freeze({
    id: 'fleet_delivery',
    nameBn: 'ফ্লিট ও ডেলিভারি',
    nameEn: 'Fleet & Delivery Management',
    comingSoon: true,
  }),
  project_contract: Object.freeze({
    id: 'project_contract',
    nameBn: 'প্রজেক্ট ও চুক্তি',
    nameEn: 'Project & Contract Management',
    comingSoon: true,
  }),
  property_management: Object.freeze({
    id: 'property_management',
    nameBn: 'প্রোপার্টি ব্যবস্থাপনা',
    nameEn: 'Property Management',
    comingSoon: true,
  }),
  rental_asset: Object.freeze({
    id: 'rental_asset',
    nameBn: 'ভাড়া ও সম্পদ ব্যবস্থাপনা',
    nameEn: 'Rental & Asset Management',
    comingSoon: true,
  }),
  subscription_recurring_billing: Object.freeze({
    id: 'subscription_recurring_billing',
    nameBn: 'সাবস্ক্রিপশন ও রিকারিং বিলিং',
    nameEn: 'Subscription & Recurring Billing',
    comingSoon: false,
  }),
  agriculture_farm: Object.freeze({
    id: 'agriculture_farm',
    nameBn: 'কৃষি ও খামার',
    nameEn: 'Agriculture & Farm Management',
    comingSoon: true,
  }),
  weighbridge: Object.freeze({
    id: 'weighbridge',
    nameBn: 'ওয়েব্রিজ ব্যবস্থাপনা',
    nameEn: 'Weighbridge Management',
    comingSoon: true,
  }),
  laboratory: Object.freeze({
    id: 'laboratory',
    nameBn: 'ল্যাবরেটরি ব্যবস্থাপনা',
    nameEn: 'Laboratory Management',
    comingSoon: true,
  }),
  document_compliance: Object.freeze({
    id: 'document_compliance',
    nameBn: 'ডকুমেন্ট ও কমপ্লায়েন্স',
    nameEn: 'Document & Compliance Management',
    comingSoon: true,
  }),
  nonprofit_donor: Object.freeze({
    id: 'nonprofit_donor',
    nameBn: 'এনজিও ও দাতা ব্যবস্থাপনা',
    nameEn: 'Nonprofit & Donor Management',
    comingSoon: true,
  }),
  hr_payroll_attendance: Object.freeze({
    id: 'hr_payroll_attendance',
    nameBn: 'এইচআর, হাজিরা ও বেতন',
    nameEn: 'HR, Attendance & Payroll',
    comingSoon: false,
  }),
  warranty_repair_jobs: Object.freeze({
    id: 'warranty_repair_jobs',
    nameBn: 'ওয়ারেন্টি ও সার্ভিসিং',
    nameEn: 'Warranty, Service & Repair Jobs',
    comingSoon: false,
  }),
  promotions_loyalty: Object.freeze({
    id: 'promotions_loyalty',
    nameBn: 'প্রমোশন, লয়্যালটি ও ভাউচার',
    nameEn: 'Promotions, Loyalty & Vouchers',
    comingSoon: false,
  }),
  precious_metals: Object.freeze({
    id: 'precious_metals',
    nameBn: 'স্বর্ণ ও অলংকার',
    nameEn: 'Precious Metals (gold rate, weight, karat, making charge)',
    comingSoon: false,
  }),
  online_marketplace_channel: Object.freeze({
    id: 'online_marketplace_channel',
    nameBn: 'অনলাইন, এফ-কমার্স ও গ্রামীণ বাজার',
    nameEn: 'Online, F-commerce & Grameen Bazaar Channel',
    comingSoon: false,
  }),
  cold_storage: Object.freeze({
    id: 'cold_storage',
    nameBn: 'কোল্ড স্টোরেজ',
    nameEn: 'Cold Storage (chambers, depositors, lots, storage fees)',
    comingSoon: true,
  }),
});

const packIdOf = (pack) => (typeof pack === 'string' ? pack : pack && pack.id);

export function featuresOfPacks(packIds) {
  const out = new Set();
  (packIds || []).forEach((pack) => {
    const id = packIdOf(pack);
    (PACK_FEATURES[id] || []).forEach((f) => out.add(f));
  });
  return [...out];
}

/** Is the active business filtered by its type? (It has an industry block; platform admins have none.) */
export function isPackMode(entitlements) {
  return Boolean(entitlements && entitlements.industry);
}

export function industryFeaturesOf(entitlements) {
  if (!isPackMode(entitlements)) return null;
  const packs = Array.isArray(entitlements.industry.packs) ? entitlements.industry.packs : [];
  return new Set([...CORE_FEATURES, ...featuresOfPacks(packs)]);
}

/** Does every business have this (one feature or any of several, or none asked)? */
export function coreAllows(feature) {
  if (!feature) return true;
  const wanted = Array.isArray(feature) ? feature : [feature];
  return wanted.some((f) => CORE_FEATURES.includes(f));
}

export function industryAllows(entitlements, feature) {
  if (!feature) return true;
  const allowed = industryFeaturesOf(entitlements);
  if (!allowed) return true;
  const wanted = Array.isArray(feature) ? feature : [feature];
  return wanted.some((f) => allowed.has(f));
}

export function upcomingPacksOf(entitlements) {
  if (!isPackMode(entitlements)) return [];
  const packs = Array.isArray(entitlements.industry.packs) ? entitlements.industry.packs : [];
  return packs
    .map((pack) => PACK_META[packIdOf(pack)])
    .filter((meta) => meta && meta.comingSoon);
}

export function packForFeature(feature) {
  if (!feature) return null;
  for (const [packId, features] of Object.entries(PACK_FEATURES)) {
    if (features.includes(feature)) return packId;
  }
  return null;
}

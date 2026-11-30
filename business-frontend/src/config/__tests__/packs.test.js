import fs from 'fs';
import path from 'path';
import {
  OPTIONAL_PACKS,
  CORE_FEATURES,
  PACK_FEATURES,
  PACK_META,
  featuresOfPacks,
  isPackMode,
  industryFeaturesOf,
  industryAllows,
  upcomingPacksOf,
  packForFeature,
} from '../packs';

const taxonomy = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../../../bangladesh_erp_industry_taxonomy.json'), 'utf8'),
);

const PHARMACY = {
  planCode: 'byabshayi',
  legacy: false,
  features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'warehouses', 'stock_transfer', 'batch_expiry'],
  industry: {
    featureMode: 'packs',
    subIndustryId: 'pharmacy_medical_retail',
    packs: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry'],
  },
};

const MOBILE_SHOP = {
  planCode: 'byabshayi',
  legacy: false,
  features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'warehouses', 'stock_transfer', 'batch_expiry', 'serial_warranty'],
  industry: {
    featureMode: 'packs',
    subIndustryId: 'electronics_technology_telecom_retail',
    packs: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'batch_serial_expiry', 'warranty_repair_jobs'],
  },
};

const GROCERY = {
  planCode: 'byabshayi',
  legacy: false,
  features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'warehouses', 'stock_transfer'],
  industry: {
    featureMode: 'packs',
    subIndustryId: 'retail_supermarkets_ecommerce',
    packs: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'promotions_loyalty', 'online_marketplace_channel'],
  },
};

const RESTAURANT = {
  planCode: 'enterprise',
  legacy: false,
  features: ['marketplace', 'pos', 'inventory', 'sales', 'purchasing', 'customers', 'khata', 'reports', 'accounting', 'warehouses', 'stock_transfer', 'hr', 'payroll'],
  industry: {
    featureMode: 'packs',
    subIndustryId: 'restaurant_food_beverage',
    packs: ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier', 'restaurant_kitchen', 'hr_payroll_attendance'],
  },
};

describe('capability pack registry vs taxonomy', () => {
  it('matches every capability_packs id in bangladesh_erp_industry_taxonomy.json', () => {
    const taxonomyIds = taxonomy.capability_packs.map((p) => p.id).sort();
    expect(Object.keys(PACK_FEATURES).sort()).toEqual(taxonomyIds);
    expect(Object.keys(PACK_META).sort()).toEqual(taxonomyIds);
  });

  it('has Bangla/English names and comingSoon matching taxonomy build_status', () => {
    taxonomy.capability_packs.forEach((pack) => {
      const meta = PACK_META[pack.id];
      expect(meta).toBeDefined();
      expect(typeof meta.nameBn).toBe('string');
      expect(meta.nameBn.trim().length).toBeGreaterThan(0);
      expect(typeof meta.nameEn).toBe('string');
      expect(meta.nameEn.trim().length).toBeGreaterThan(0);
      expect(meta.comingSoon).toBe(String(pack.build_status || '').startsWith('not built'));
    });
  });

  it('keeps CORE_FEATURES and each pack feature disjoint', () => {
    const seen = new Set(CORE_FEATURES);
    expect(seen.size).toBe(CORE_FEATURES.length);
    Object.values(PACK_FEATURES).forEach((list) => {
      list.forEach((f) => {
        expect(seen.has(f)).toBe(false);
        seen.add(f);
      });
    });
  });
});

describe('OPTIONAL_PACKS', () => {
  it('is the same list as the backend', () => {
    const backend = fs.readFileSync(path.resolve(__dirname, '../../../../business-backend/src/plans/packs.js'), 'utf8');
    const declared = backend.split('const OPTIONAL_PACKS = Object.freeze([')[1].split(']')[0];
    expect(OPTIONAL_PACKS).toEqual(declared.match(/[a-z_]+/g));
    expect(Object.isFrozen(OPTIONAL_PACKS)).toBe(true);
  });
});

describe('isPackMode', () => {
  it('is false without an industry block (nothing loaded, platform admins, no business)', () => {
    expect(isPackMode(null)).toBe(false);
    expect(isPackMode({ planCode: 'byabshayi', features: ['pos', 'hr'] })).toBe(false);
  });

  it('is true whenever the business has an industry block', () => {
    expect(isPackMode(PHARMACY)).toBe(true);
    const block = { industry: { subIndustryId: 'p', packs: ['batch_serial_expiry'] } };
    expect(isPackMode(block)).toBe(true);
    expect(industryAllows(block, 'restaurant')).toBe(false);
    expect(industryAllows(block, 'batch_expiry')).toBe(true);
  });
});

describe('featuresOfPacks and industryFeaturesOf', () => {
  it('collects unique feature keys from pack ids', () => {
    expect(featuresOfPacks(['pos_retail_operations', 'batch_serial_expiry'])).toEqual(['pos', 'batch_expiry']);
    expect(featuresOfPacks(['unknown_pack'])).toEqual([]);
  });

  it('computes core + pack features for pack-mode businesses and null otherwise', () => {
    expect(industryFeaturesOf(null)).toBeNull();
    expect(industryFeaturesOf({ planCode: 'dokandar', features: ['pos'] })).toBeNull();
    const feats = industryFeaturesOf(PHARMACY);
    expect(feats.has('accounting')).toBe(true);
    expect(feats.has('pos')).toBe(true);
    expect(feats.has('batch_expiry')).toBe(true);
    expect(feats.has('hr')).toBe(false);
  });
});

describe('industryAllows', () => {
  it('allows everything without an industry block', () => {
    expect(industryAllows(null, 'serial_warranty')).toBe(true);
    expect(industryAllows({ planCode: 'dokandar', features: ['pos'] }, 'hr')).toBe(true);
  });

  it('allows null or empty feature checks', () => {
    expect(industryAllows(PHARMACY, null)).toBe(true);
    expect(industryAllows(PHARMACY, undefined)).toBe(true);
  });

  it('enforces Pharmacy packs vs core', () => {
    ['accounting', 'sales', 'khata', 'inventory', 'pos', 'warehouses', 'stock_transfer', 'batch_expiry'].forEach((f) => {
      expect(industryAllows(PHARMACY, f)).toBe(true);
    });
    ['serial_warranty', 'hr', 'payroll', 'courier'].forEach((f) => {
      expect(industryAllows(PHARMACY, f)).toBe(false);
    });
  });

  it('keeps Daraz in every industry (core)', () => {
    expect(CORE_FEATURES).toContain('daraz');
    [PHARMACY, MOBILE_SHOP, GROCERY, RESTAURANT].forEach((business) => {
      expect(industryAllows(business, 'daraz')).toBe(true);
    });
  });

  it('enforces Mobile shop and Restaurant packs', () => {
    expect(industryAllows(MOBILE_SHOP, 'serial_warranty')).toBe(true);
    expect(industryAllows(MOBILE_SHOP, 'hr')).toBe(false);
    expect(industryAllows(RESTAURANT, 'hr')).toBe(true);
    expect(industryAllows(RESTAURANT, 'payroll')).toBe(true);
    expect(industryAllows(RESTAURANT, 'serial_warranty')).toBe(false);
  });

  it('accepts an array of features and allows if any matches', () => {
    expect(industryAllows(PHARMACY, ['serial_warranty', 'inventory'])).toBe(true);
    expect(industryAllows(PHARMACY, ['serial_warranty', 'hr'])).toBe(false);
  });
});

describe('upcomingPacksOf', () => {
  it('returns empty array outside pack mode or when all packs are built/partial', () => {
    expect(upcomingPacksOf(null)).toEqual([]);
    expect(upcomingPacksOf({ planCode: 'byabshayi', features: [] })).toEqual([]);
    expect(upcomingPacksOf(PHARMACY)).toEqual([]);
  });

  it('returns comingSoon packs for industries with unbuilt Phase 9/10 packs', () => {
    expect(upcomingPacksOf(GROCERY).map((p) => p.id)).toEqual([]);
    expect(upcomingPacksOf(RESTAURANT).map((p) => p.id)).toEqual([]);
    expect(upcomingPacksOf({
      industry: { featureMode: 'packs', packs: ['cold_storage', 'manufacturing_production'] },
    }).map((p) => p.id)).toEqual(['cold_storage', 'manufacturing_production']);
  });
});

describe('packForFeature', () => {
  it('maps pack features to their pack id and core features to null', () => {
    expect(packForFeature('pos')).toBe('pos_retail_operations');
    expect(packForFeature('serial_warranty')).toBe('warranty_repair_jobs');
    expect(packForFeature('hr')).toBe('hr_payroll_attendance');
    expect(packForFeature('sales')).toBeNull();
  });
});

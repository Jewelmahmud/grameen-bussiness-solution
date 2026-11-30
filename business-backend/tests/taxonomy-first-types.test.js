jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');

const read = (...parts) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8'));
const root = read('..', 'bangladesh_erp_industry_taxonomy.json');
const copy = read('taxonomy', 'bangladesh_erp_industry_taxonomy.json');
const legacy = read('schemas', 'data', 'legacy-business-type-map.json');
const bn = read('schemas', 'data', 'taxonomy-bn.json');

const group = (id) => root.industry_groups.find((g) => g.id === id);
const sub = (id) => root.industry_groups.flatMap((g) => g.sub_industries).find((s) => s.id === id);
const mapping = (name) => legacy.mappings.find((m) => m.name === name);

const BASE = ['pos_retail_operations', 'inventory_warehouse', 'procurement_supplier'];

describe('taxonomy 1.2.0: the first business types', () => {
  it('the two taxonomy copies are identical', () => expect(copy).toEqual(root));

  it('carries the new version, and the mapping follows it', () => {
    expect(root.schema_version).toBe('1.2.0');
    expect(legacy.taxonomy_version).toBe('1.2.0');
    expect(root.changelog[root.changelog.length - 1].version).toBe('1.2.0');
  });

  it('first types start with the agreed packs', () => {
    expect(sub('pharmacy_medical_retail').default_capability_packs).toEqual([...BASE, 'batch_serial_expiry']);
    expect(sub('electronics_technology_telecom_retail').default_capability_packs).toEqual([...BASE, 'warranty_repair_jobs']);
    expect(sub('retail_supermarkets_ecommerce').default_capability_packs)
      .toEqual([...BASE, 'promotions_loyalty', 'online_marketplace_channel']);
    expect(sub('hardware_building_retail')).toMatchObject({
      status: 'available', default_capability_packs: BASE, business_types: ['Hardware shops'],
    });
    expect(group('commerce_trading_retail').sub_industries.map((s) => s.id)).toContain('hardware_building_retail');
  });

  it('the old Hardware Store type is a hardware shop', () => {
    expect(mapping('Hardware Store')).toMatchObject({
      sub_industry: 'hardware_building_retail', business_type: 'Hardware shops', confidence: 'exact',
    });
    expect(mapping('Hardware Store').note).toBeUndefined();
  });

  it('Bangla names exist', () => {
    expect(bn.subIndustries.hardware_building_retail).toBe('হার্ডওয়্যার, স্যানিটারি ও নির্মাণ সামগ্রী');
    expect(bn.businessTypes.hardware_shops).toBe('হার্ডওয়্যার দোকান');
  });

  it('the review file says what the table decides', () => {
    const review = fs.readFileSync(
      path.join(__dirname, '..', '..', 'business-frontend', 'docs', 'phase3-business-type-mapping.md'), 'utf8',
    );
    expect(review).not.toContain('Existing businesses keep their features');
    expect(review).toContain("It decides a business's packs and modules.");
    expect(review).not.toContain('switch script');
  });
});

import {
  IMPORT_TYPES,
  IMPORT_TEMPLATES,
  EXPORT_ENTITY_OPTIONS,
  buildTemplateCsv,
} from '../importTemplates';

describe('importTemplates', () => {
  test('defines products, customers, and opening_stock templates', () => {
    expect(IMPORT_TYPES.map((t) => t.id)).toEqual(['products', 'customers', 'opening_stock']);
    expect(IMPORT_TEMPLATES.products.columns).toHaveLength(6);
    expect(IMPORT_TEMPLATES.customers.columns).toHaveLength(5);
    expect(IMPORT_TEMPLATES.opening_stock.columns).toHaveLength(3);
    expect(EXPORT_ENTITY_OPTIONS).toHaveLength(6);
  });

  test('buildTemplateCsv outputs UTF-8 BOM CSV with header and sample row', () => {
    const csv = buildTemplateCsv('products');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('name,sku,selling_price');
    expect(csv).toContain('মিনিকেট চাল (৫ কেজি)');
  });
});

/** Pure helpers for product variants (catalog.product_variants). */

export const normalizeVariant = (v) => ({
  id: v.variant_uuid,
  name: v.variant_name || '',
  sku: v.sku || '',
  barcode: v.barcode || '',
  costPrice: Number(v.cost_price) || 0,
  sellingPrice: Number(v.selling_price) || 0,
  attributes: v.variant_attributes && typeof v.variant_attributes === 'object' ? v.variant_attributes : {},
  isActive: v.is_active !== false,
});

export const validateVariant = ({ name, sku, sellingPrice }) => {
  const errors = {};
  if (!String(name || '').trim()) errors.name = 'Name is required';
  if (!String(sku || '').trim()) errors.sku = 'SKU is required';
  if (!(Number(sellingPrice) > 0)) errors.sellingPrice = 'Selling price must be above zero';
  return errors;
};

export const buildVariantPayload = ({ name, sku, sellingPrice, costPrice, barcode }) => {
  const payload = {
    variant_name: String(name).trim(),
    sku: String(sku).trim(),
    selling_price: Number(sellingPrice),
    cost_price: Number(costPrice) || 0,
  };
  const code = String(barcode || '').trim();
  if (code) payload.barcode = code;
  return payload;
};

/** Product form ⇄ API for the warranty fields (has_warranty, warranty_period months, warranty_type, requires_serial). */

export const WARRANTY_TYPES = [
  { value: 'company', label: 'Company (manufacturer)' },
  { value: 'shop', label: 'Shop' },
];

const truthy = (v) => v === true || v === 'true';

export const warrantyFormFromProduct = (p = {}) => ({
  hasWarranty: truthy(p.has_warranty),
  months: p.warranty_period ? String(p.warranty_period) : '',
  type: p.warranty_type || 'company',
  requiresSerial: truthy(p.requires_serial),
});

/** API fields for create / update. Returns { error } when warranty is on without valid months. */
export function warrantyPayload(form) {
  if (!form.hasWarranty) return { has_warranty: 'false', requires_serial: 'false' };
  const months = Number(form.months);
  if (!Number.isInteger(months) || months <= 0) return { error: 'Warranty months must be a whole number above 0' };
  return {
    has_warranty: 'true',
    warranty_period: months,
    warranty_type: form.type || 'company',
    requires_serial: form.requiresSerial ? 'true' : 'false',
  };
}

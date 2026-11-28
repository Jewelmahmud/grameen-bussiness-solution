/** What the header search offers (GET /reports/search) and which page shows each result. */
import { memberAllows } from '../staff/staffData';
import { planAllows } from '../config/planFeatures';
import { industryAllows } from '../config/packs';
import { formatMoney } from '../utils/format';

const BASE = '/business/dashboard';
const at = (page, q) => `${BASE}/${page}?q=${encodeURIComponent(q)}`;
const DOCUMENT_TABS = { quotation: 'quotations', proforma: 'proformas', sales_order: 'orders' };
const DOCUMENT_NAMES = { quotation: 'কোটেশন', proforma: 'প্রোফর্মা', sales_order: 'সেলস অর্ডার' };

/** The search is part of the reports API: the same plan and role rules decide who is offered it. */
export const canSearch = (entitlements) => planAllows(entitlements, 'reports')
  && industryAllows(entitlements, 'reports') && memberAllows(entitlements, 'reports', 'read');

export function searchOptions(found) {
  const option = (group, key, label, secondary, path) => ({ group, key: `${group}:${key}`, label, secondary, path });
  return [
    ...(found?.products || []).map((p) => option('পণ্য', p.product_uuid, p.name,
      [p.sku, formatMoney(p.selling_price)].filter(Boolean).join(' · '), at('products', p.name))),
    ...(found?.customers || []).map((c) => option('ক্রেতা', c.customer_uuid, c.name || c.phone, c.phone || '',
      at('contacts', c.phone || c.name))),
    ...(found?.suppliers || []).map((s) => option('সরবরাহকারী', s.supplier_uuid, s.name, s.phone || '', at('contacts', s.name))),
    ...(found?.orders || []).map((o) => {
      const tab = DOCUMENT_TABS[o.sale_type];
      const path = tab
        ? `${BASE}/sales?tab=${tab}`
        : `${at('sales', o.order_number)}&invoice=${encodeURIComponent(o.order_uuid)}`;
      return option('বিক্রয় ও ডকুমেন্ট', o.order_uuid, o.order_number,
        [DOCUMENT_NAMES[o.sale_type] || 'বিক্রয়', formatMoney(o.total_amount)].join(' · '), path);
    }),
  ];
}

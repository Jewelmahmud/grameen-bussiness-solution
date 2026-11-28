import { buildCsv, downloadCsv } from '../utils/csvExport';

export const IMPORT_TYPES = [
  { id: 'products', label: 'পণ্য' },
  { id: 'customers', label: 'গ্রাহক' },
  { id: 'opening_stock', label: 'প্রারম্ভিক স্টক' },
];

export const EXPORT_ENTITY_OPTIONS = [
  { id: 'products', label: 'পণ্য (Products)' },
  { id: 'customers', label: 'গ্রাহক (Customers)' },
  { id: 'stock', label: 'বর্তমান স্টক (Stock)' },
  { id: 'suppliers', label: 'সরবরাহকারী (Suppliers)' },
  { id: 'orders', label: 'বিক্রয় অর্ডার (Orders)' },
  { id: 'expenses', label: 'খরচ (Expenses)' },
];

export const IMPORT_TEMPLATES = {
  products: {
    filename: 'products-import-template.csv',
    columns: [
      { key: 'name', label: 'name' },
      { key: 'sku', label: 'sku' },
      { key: 'selling_price', label: 'selling_price' },
      { key: 'cost_price', label: 'cost_price' },
      { key: 'mrp', label: 'mrp' },
      { key: 'alert_quantity', label: 'alert_quantity' },
    ],
    sampleRows: [
      {
        name: 'মিনিকেট চাল (৫ কেজি)',
        sku: 'RICE-MIN-5KG',
        selling_price: 380,
        cost_price: 340,
        mrp: 400,
        alert_quantity: 10,
      },
    ],
  },
  customers: {
    filename: 'customers-import-template.csv',
    columns: [
      { key: 'name', label: 'name' },
      { key: 'phone', label: 'phone' },
      { key: 'opening_due', label: 'opening_due' },
      { key: 'credit_limit', label: 'credit_limit' },
      { key: 'notes', label: 'notes' },
    ],
    sampleRows: [
      {
        name: 'মোঃ করিম উদ্দিন',
        phone: '01711000111',
        opening_due: 500,
        credit_limit: 10000,
        notes: 'নিয়মিত গ্রাহক',
      },
    ],
  },
  opening_stock: {
    filename: 'opening-stock-import-template.csv',
    columns: [
      { key: 'sku', label: 'sku' },
      { key: 'quantity', label: 'quantity' },
      { key: 'warehouse_code', label: 'warehouse_code' },
    ],
    sampleRows: [
      {
        sku: 'RICE-MIN-5KG',
        quantity: 25,
        warehouse_code: 'WH-001',
      },
    ],
  },
};

export function buildTemplateCsv(type = 'products') {
  const tpl = IMPORT_TEMPLATES[type] || IMPORT_TEMPLATES.products;
  return buildCsv(tpl.columns, tpl.sampleRows);
}

export function downloadImportTemplate(type = 'products') {
  const tpl = IMPORT_TEMPLATES[type] || IMPORT_TEMPLATES.products;
  return downloadCsv({
    filename: tpl.filename,
    columns: tpl.columns,
    rows: tpl.sampleRows,
  });
}

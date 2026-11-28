/**
 * Which records may carry files, who may touch them, and which files are accepted. A file is accepted by
 * what its first bytes say it is, never by its name or by what the sender claims.
 */
const { isSaleSql } = require('../sales/salesDocRules');

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_NAME = 200;

/** module: staff rights (auth/permissions.js). feature: the plan feature of the record's screens. */
const record = (module, feature, table, idColumn, extra = '') => Object.freeze({
  module,
  feature,
  existsSql: `SELECT 1 AS found FROM ${table} WHERE tenant_uuid = $1 AND business_uuid = $2 AND ${idColumn} = $3${extra}`,
});

const ENTITIES = Object.freeze({
  purchase_order: record('purchasing', 'purchasing', 'purchasing.purchase_orders', 'po_uuid'),
  supplier_bill: record('purchasing', 'purchasing', 'purchasing.supplier_bills', 'bill_uuid'),
  expense: record('finance', 'accounting', 'finance.expenses', 'expense_uuid'),
  sale: record('sales', 'sales', 'sales.orders', 'order_uuid', ` AND ${isSaleSql('')}`),
  customer: record('customers', 'customers', 'sales.tenant_customers', 'user_uuid'),
  supplier: record('purchasing', 'purchasing', 'purchasing.suppliers', 'supplier_uuid'),
});

const TYPES = Object.freeze({
  'application/pdf': { extensions: ['pdf'], bytes: [[0, '%PDF-']] },
  'image/jpeg': { extensions: ['jpg', 'jpeg'], bytes: [[0, [0xff, 0xd8, 0xff]]] },
  'image/png': { extensions: ['png'], bytes: [[0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]]] },
  'image/webp': { extensions: ['webp'], bytes: [[0, 'RIFF'], [8, 'WEBP']] },
});

const matches = (buffer, [offset, expected]) => {
  const want = Buffer.from(expected);
  return buffer.length >= offset + want.length && buffer.subarray(offset, offset + want.length).equals(want);
};

/** The accepted type a file's content is, or null. */
function sniffType(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  return Object.keys(TYPES).find((type) => TYPES[type].bytes.every((rule) => matches(buffer, rule))) || null;
}

const extensionOf = (type) => TYPES[type].extensions[0];

/** The sender's file name without folders or control characters, ending in an extension of its real type. */
function cleanName(original, type) {
  const base = String(original || '').split(/[\\/]/).pop()
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"<>|*?:]/g, '')
    .trim();
  const dot = base.lastIndexOf('.');
  const given = dot > 0 ? base.slice(dot + 1) : '';
  const keeps = TYPES[type].extensions.includes(given.toLowerCase());
  const stem = (dot > 0 ? base.slice(0, dot) : base).replace(/^\.+/, '') || 'file';
  const extension = keeps ? given : extensionOf(type);
  return `${stem.slice(0, MAX_NAME - extension.length - 1)}.${extension}`;
}

module.exports = { MAX_BYTES, ENTITIES, sniffType, extensionOf, cleanName };

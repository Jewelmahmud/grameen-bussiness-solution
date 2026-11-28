/**
 * Pure RFC 4180 CSV parser, bilingual header alias normalizer, row validators
 * (products, customers, opening stock), and formula-safe UTF-8 BOM CSV builder.
 */

const MAX_IMPORT_ROWS = 500;
const NUMERIC_RE = /^-?\d+(\.\d+)?$/;

const HEADER_ALIASES = Object.freeze({
  name: 'name',
  'নাম': 'name',
  product_name: 'name',
  'পণ্যের নাম': 'name',
  customer_name: 'name',
  'গ্রাহকের নাম': 'name',
  sku: 'sku',
  'এসকেইউ': 'sku',
  product_code: 'sku',
  'কোড': 'sku',
  barcode: 'barcode',
  'বারকোড': 'barcode',
  selling_price: 'selling_price',
  'বিক্রয় মূল্য': 'selling_price',
  price: 'selling_price',
  'মূল্য': 'selling_price',
  cost_price: 'cost_price',
  'ক্রয় মূল্য': 'cost_price',
  cost: 'cost_price',
  mrp: 'mrp',
  'সর্বোচ্চ খুচরা মূল্য': 'mrp',
  wholesale_price: 'wholesale_price',
  'পাইকারি মূল্য': 'wholesale_price',
  alert_quantity: 'alert_quantity',
  'সতর্কতা পরিমাণ': 'alert_quantity',
  low_stock: 'alert_quantity',
  description: 'description',
  'বিবরণ': 'description',
  phone: 'phone',
  'ফোন': 'phone',
  mobile: 'phone',
  'মোবাইল': 'phone',
  email: 'email',
  'ইমেইল': 'email',
  opening_due: 'opening_due',
  opening_balance: 'opening_due',
  'আগের বাকি': 'opening_due',
  'পূর্বের বাকি': 'opening_due',
  credit_limit: 'credit_limit',
  'বাকির সীমা': 'credit_limit',
  customer_type: 'customer_type',
  'গ্রাহকের ধরন': 'customer_type',
  notes: 'notes',
  'নোট': 'notes',
  quantity: 'quantity',
  qty: 'quantity',
  'পরিমাণ': 'quantity',
  'স্টক পরিমাণ': 'quantity',
  warehouse_code: 'warehouse_code',
  'গুদাম কোড': 'warehouse_code',
  warehouse: 'warehouse_code',
});

function normalizeHeader(raw) {
  const cleaned = String(raw || '').trim();
  const lower = cleaned.toLowerCase();
  return HEADER_ALIASES[lower] || HEADER_ALIASES[cleaned] || lower.replace(/\s+/g, '_');
}

/** Parse CSV string into normalized header list + row objects with 1-based `_rowNumber`. */
function parseCsv(rawText) {
  if (rawText === null || rawText === undefined) {
    return { headers: [], rows: [] };
  }
  const text = String(rawText).replace(/^\uFEFF/, '');
  if (!text.trim()) {
    return { headers: [], rows: [] };
  }

  const matrix = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    matrix.push(row);
  }

  if (matrix.length === 0) return { headers: [], rows: [] };
  const headers = matrix[0].map(normalizeHeader);

  const rows = [];
  for (let idx = 1; idx < matrix.length; idx += 1) {
    const rawRow = matrix[idx];
    const hasContent = rawRow.some((v) => String(v || '').trim() !== '');
    if (!hasContent) continue;
    const obj = { _rowNumber: idx + 1 };
    headers.forEach((h, colIdx) => {
      if (h) obj[h] = String(rawRow[colIdx] ?? '').trim();
    });
    rows.push(obj);
    if (rows.length > MAX_IMPORT_ROWS) {
      const err = new Error('একবারে সর্বোচ্চ ৫০০টি সারি ইমপোর্ট করা যাবে');
      err.statusCode = 400;
      throw err;
    }
  }

  return { headers, rows };
}

function nonNegativeNumber(raw, defaultValue = 0) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return defaultValue;
  const num = Number(String(raw).replace(/,/g, '').trim());
  if (!Number.isFinite(num) || num < 0) return null;
  return Number(num.toFixed(2));
}

function validateProductRows(rows = []) {
  const valid = [];
  const errors = [];
  const seenSkus = new Set();

  (Array.isArray(rows) ? rows : []).forEach((row, index) => {
    const rowNum = row._rowNumber || index + 2;
    const name = String(row.name || '').trim();
    if (!name) {
      errors.push({ row: rowNum, message: 'পণ্যের নাম প্রয়োজন' });
      return;
    }

    const sellingPrice = nonNegativeNumber(row.selling_price, null);
    if (sellingPrice === null) {
      errors.push({ row: rowNum, message: 'সঠিক বিক্রয় মূল্য (০ বা বেশি) প্রয়োজন' });
      return;
    }

    const costPrice = nonNegativeNumber(row.cost_price, 0);
    if (costPrice === null) {
      errors.push({ row: rowNum, message: 'ক্রয় মূল্য সঠিক নয়' });
      return;
    }

    const mrp = row.mrp !== undefined && String(row.mrp).trim() !== '' ? nonNegativeNumber(row.mrp, null) : null;
    if (row.mrp && mrp === null) {
      errors.push({ row: rowNum, message: 'সর্বোচ্চ খুচরা মূল্য (MRP) সঠিক নয়' });
      return;
    }

    const wholesalePrice = row.wholesale_price !== undefined && String(row.wholesale_price).trim() !== ''
      ? nonNegativeNumber(row.wholesale_price, null)
      : null;
    if (row.wholesale_price && wholesalePrice === null) {
      errors.push({ row: rowNum, message: 'পাইকারি মূল্য সঠিক নয়' });
      return;
    }

    const sku = row.sku ? String(row.sku).trim().slice(0, 100) : null;
    if (sku) {
      const key = sku.toLowerCase();
      if (seenSkus.has(key)) {
        errors.push({ row: rowNum, message: `ফাইলের মধ্যে ডুপ্লিকেট SKU: ${sku}` });
        return;
      }
      seenSkus.add(key);
    }

    const alertQty = nonNegativeNumber(row.alert_quantity, 10);

    valid.push({
      _rowNumber: rowNum,
      name: name.slice(0, 255),
      sku,
      barcode: row.barcode ? String(row.barcode).trim().slice(0, 100) : null,
      selling_price: sellingPrice,
      cost_price: costPrice,
      mrp,
      wholesale_price: wholesalePrice,
      alert_quantity: alertQty === null ? 10 : Math.floor(alertQty),
      description: row.description ? String(row.description).trim().slice(0, 2000) : null,
    });
  });

  return { valid, errors };
}

function validateCustomerRows(rows = []) {
  const valid = [];
  const errors = [];

  (Array.isArray(rows) ? rows : []).forEach((row, index) => {
    const rowNum = row._rowNumber || index + 2;
    const name = String(row.name || '').trim();
    if (!name) {
      errors.push({ row: rowNum, message: 'গ্রাহকের নাম প্রয়োজন' });
      return;
    }

    const openingDue = nonNegativeNumber(row.opening_due, 0);
    if (openingDue === null) {
      errors.push({ row: rowNum, message: 'আগের বাকি ০ বা তার বেশি হতে হবে' });
      return;
    }

    const creditLimit = nonNegativeNumber(row.credit_limit, 0);
    if (creditLimit === null) {
      errors.push({ row: rowNum, message: 'বাকির সীমা ০ বা তার বেশি হতে হবে' });
      return;
    }

    valid.push({
      _rowNumber: rowNum,
      name: name.slice(0, 255),
      phone: row.phone ? String(row.phone).trim().slice(0, 30) : null,
      email: row.email ? String(row.email).trim().slice(0, 255) : null,
      opening_due: openingDue,
      credit_limit: creditLimit,
      customer_type: row.customer_type ? String(row.customer_type).trim().slice(0, 50) : 'retail',
      notes: row.notes ? String(row.notes).trim().slice(0, 1000) : null,
    });
  });

  return { valid, errors };
}

function validateOpeningStockRows(rows = []) {
  const valid = [];
  const errors = [];

  (Array.isArray(rows) ? rows : []).forEach((row, index) => {
    const rowNum = row._rowNumber || index + 2;
    const sku = String(row.sku || '').trim();
    if (!sku) {
      errors.push({ row: rowNum, message: 'পণ্যের SKU প্রয়োজন' });
      return;
    }

    const qty = Number(String(row.quantity ?? '').replace(/,/g, '').trim());
    if (!Number.isFinite(qty) || qty <= 0) {
      errors.push({ row: rowNum, message: 'স্টকের পরিমাণ ০-এর বেশি হতে হবে' });
      return;
    }

    valid.push({
      _rowNumber: rowNum,
      sku: sku.slice(0, 100),
      quantity: Number(qty.toFixed(3)),
      warehouse_code: row.warehouse_code ? String(row.warehouse_code).trim().slice(0, 50) : null,
    });
  });

  return { valid, errors };
}

function escapeCsvCell(raw) {
  if (raw === null || raw === undefined) return '';
  let str = String(raw);
  if (str.length > 0) {
    const first = str[0];
    const isFormula =
      first === '='
      || first === '+'
      || first === '@'
      || (first === '-' && !NUMERIC_RE.test(str));
    if (isFormula) {
      str = `'${str}`;
    }
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(columns, rows) {
  const cols = Array.isArray(columns) ? columns : [];
  const list = Array.isArray(rows) ? rows : [];
  const header = cols.map((c) => escapeCsvCell(c.label)).join(',');
  const lines = list.map((r) =>
    cols
      .map((c) => escapeCsvCell(typeof c.value === 'function' ? c.value(r) : r?.[c.key]))
      .join(','),
  );
  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}

module.exports = {
  MAX_IMPORT_ROWS,
  HEADER_ALIASES,
  parseCsv,
  validateProductRows,
  validateCustomerRows,
  validateOpeningStockRows,
  escapeCsvCell,
  toCsv,
};

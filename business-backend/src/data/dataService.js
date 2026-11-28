const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const ProductModel = require('../models/ProductModel');
const CustomerModel = require('../models/CustomerModel');
const StockLedger = require('../inventory/stockLedger');
const {
  validateProductRows,
  validateCustomerRows,
  validateOpeningStockRows,
  toCsv,
} = require('./csvParser');

const EXPORT_ENTITIES = Object.freeze(['products', 'customers', 'stock', 'suppliers', 'orders', 'expenses']);

const CSV_COLUMNS = Object.freeze({
  products: [
    { key: 'name', label: 'নাম' },
    { key: 'sku', label: 'এসকেইউ' },
    { key: 'barcode', label: 'বারকোড' },
    { key: 'cost_price', label: 'ক্রয় মূল্য' },
    { key: 'selling_price', label: 'বিক্রয় মূল্য' },
    { key: 'mrp', label: 'সর্বোচ্চ খুচরা মূল্য' },
    { key: 'alert_quantity', label: 'সতর্কতা পরিমাণ' },
    { key: 'is_active', label: 'সক্রিয়' },
  ],
  customers: [
    { key: 'customer_code', label: 'কোড' },
    { key: 'name', label: 'নাম' },
    { key: 'phone', label: 'ফোন' },
    { key: 'email', label: 'ইমেইল' },
    { key: 'opening_due', label: 'আগের বাকি' },
    { key: 'credit_limit', label: 'বাকির সীমা' },
  ],
  stock: [
    { key: 'sku', label: 'এসকেইউ' },
    { key: 'product_name', label: 'পণ্য' },
    { key: 'warehouse_name', label: 'গুদাম' },
    { key: 'quantity', label: 'পরিমাণ' },
    { key: 'available_quantity', label: 'বিক্রয়যোগ্য' },
  ],
  suppliers: [
    { key: 'name', label: 'নাম' },
    { key: 'company_name', label: 'প্রতিষ্ঠান' },
    { key: 'phone', label: 'ফোন' },
    { key: 'email', label: 'ইমেইল' },
    { key: 'current_balance', label: 'বর্তমান ব্যালেন্স' },
  ],
  orders: [
    { key: 'order_number', label: 'অর্ডার নম্বর' },
    { key: 'order_date', label: 'তারিখ' },
    { key: 'channel', label: 'চ্যানেল' },
    { key: 'total_amount', label: 'মোট' },
    { key: 'paid_amount', label: 'পরিশোধিত' },
    { key: 'due_amount', label: 'বাকি' },
    { key: 'status', label: 'অবস্থা' },
  ],
  expenses: [
    { key: 'expense_number', label: 'খরচ নম্বর' },
    { key: 'expense_date', label: 'তারিখ' },
    { key: 'amount', label: 'পরিমাণ' },
    { key: 'description', label: 'বিবরণ' },
  ],
});

function assertScope(scope) {
  if (!scope || !SecurityUtils.isValidUUID(scope.tenantUuid) || !SecurityUtils.isValidUUID(scope.businessUuid)) {
    const err = new Error('টেন্যান্ট এবং ব্যবসা নির্বাচন প্রয়োজন');
    err.statusCode = 400;
    throw err;
  }
}

/**
 * Bulk CSV import (products, customers, opening stock) and business backup/export.
 */
class DataService {
  static async importProducts(scope, rows = [], { dryRun = false, userId = null, maxProductsAllowed = null } = {}) {
    assertScope(scope);
    const { tenantUuid, businessUuid } = scope;
    const { valid, errors } = validateProductRows(rows);

    const skuRows = await SafeQuery.execute(
      `SELECT LOWER(sku) AS sku
       FROM catalog.products
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND sku IS NOT NULL`,
      [tenantUuid, businessUuid],
    );
    const existingSkus = new Set((skuRows.rows || []).map((r) => r.sku));

    const toInsert = [];
    const duplicateErrors = [];
    valid.forEach((row) => {
      if (row.sku && existingSkus.has(row.sku.toLowerCase())) {
        duplicateErrors.push({ row: row._rowNumber, message: `SKU ইতিমধ্যেই আছে: ${row.sku}` });
      } else {
        toInsert.push(row);
      }
    });

    const allErrors = [...errors, ...duplicateErrors];

    if (maxProductsAllowed !== null && maxProductsAllowed !== undefined) {
      const countRes = await SafeQuery.execute(
        'SELECT COUNT(*)::int AS count FROM catalog.products WHERE tenant_uuid = $1',
        [tenantUuid],
      );
      const currentCount = Number(countRes.rows[0]?.count || 0);
      if (currentCount + toInsert.length > Number(maxProductsAllowed)) {
        const err = new Error('আপনার প্ল্যানের পণ্য সীমা অতিক্রম করবে। আরও যোগ করতে প্ল্যান আপগ্রেড করুন।');
        err.statusCode = 403;
        err.code = 'PLAN_LIMIT_REACHED';
        throw err;
      }
    }

    if (dryRun) {
      return {
        dryRun: true,
        validCount: toInsert.length,
        errorCount: allErrors.length,
        errors: allErrors,
        preview: toInsert.slice(0, 20),
        totalRows: Array.isArray(rows) ? rows.length : 0,
      };
    }

    let imported = 0;
    let skipped = duplicateErrors.length;
    const runtimeErrors = [...allErrors];

    for (const row of toInsert) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await ProductModel.createProduct({
          tenant_uuid: tenantUuid,
          business_uuid: businessUuid,
          name: row.name,
          sku: row.sku,
          barcode: row.barcode,
          selling_price: row.selling_price,
          cost_price: row.cost_price,
          mrp: row.mrp,
          wholesale_price: row.wholesale_price,
          alert_quantity: row.alert_quantity,
          description: row.description,
          created_by_uuid: userId,
        });
        imported += 1;
      } catch (err) {
        skipped += 1;
        runtimeErrors.push({ row: row._rowNumber, message: err.message || 'পণ্য সংরক্ষণ ব্যর্থ' });
      }
    }

    return {
      dryRun: false,
      imported,
      skipped,
      errors: runtimeErrors,
      totalRows: Array.isArray(rows) ? rows.length : 0,
    };
  }

  static async importCustomers(scope, rows = [], { dryRun = false } = {}) {
    assertScope(scope);
    const { valid, errors } = validateCustomerRows(rows);

    if (dryRun) {
      return {
        dryRun: true,
        validCount: valid.length,
        errorCount: errors.length,
        errors,
        preview: valid.slice(0, 20),
        totalRows: Array.isArray(rows) ? rows.length : 0,
      };
    }

    let imported = 0;
    let skipped = 0;
    const allErrors = [...errors];

    for (const row of valid) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await CustomerModel.createCustomer(scope, row);
        imported += 1;
      } catch (err) {
        skipped += 1;
        allErrors.push({ row: row._rowNumber, message: err.message || 'গ্রাহক সংরক্ষণ ব্যর্থ' });
      }
    }

    return {
      dryRun: false,
      imported,
      skipped,
      errors: allErrors,
      totalRows: Array.isArray(rows) ? rows.length : 0,
    };
  }

  static async importOpeningStock(scope, rows = [], { dryRun = false, userId = null } = {}) {
    assertScope(scope);
    const { tenantUuid, businessUuid } = scope;
    const { valid, errors } = validateOpeningStockRows(rows);

    const [productRes, warehouseRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT product_uuid, LOWER(sku) AS sku
         FROM catalog.products
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND sku IS NOT NULL`,
        [tenantUuid, businessUuid],
      ),
      SafeQuery.execute(
        `SELECT warehouse_uuid, LOWER(code) AS code, is_primary
         FROM inventory.warehouses
         WHERE tenant_uuid = $1 AND business_uuid = $2
         ORDER BY is_primary DESC, created_at ASC`,
        [tenantUuid, businessUuid],
      ),
    ]);

    const productBySku = new Map((productRes.rows || []).map((p) => [p.sku, p.product_uuid]));
    const warehouseRows = warehouseRes.rows || [];
    const primaryWarehouse = warehouseRows[0]?.warehouse_uuid || null;
    const warehouseByCode = new Map(warehouseRows.filter((w) => w.code).map((w) => [w.code, w.warehouse_uuid]));

    const resolved = [];
    const missingErrors = [];

    valid.forEach((row) => {
      const productUuid = productBySku.get(row.sku.toLowerCase());
      if (!productUuid) {
        missingErrors.push({ row: row._rowNumber, message: `পণ্য (SKU: ${row.sku}) পাওয়া যায়নি` });
        return;
      }
      const warehouseUuid = row.warehouse_code
        ? warehouseByCode.get(row.warehouse_code.toLowerCase())
        : primaryWarehouse;
      if (!warehouseUuid) {
        missingErrors.push({
          row: row._rowNumber,
          message: row.warehouse_code ? `গুদাম (${row.warehouse_code}) পাওয়া যায়নি` : 'কোনো গুদাম পাওয়া যায়নি',
        });
        return;
      }
      resolved.push({ ...row, productUuid, warehouseUuid });
    });

    const allErrors = [...errors, ...missingErrors];

    if (dryRun) {
      return {
        dryRun: true,
        validCount: resolved.length,
        errorCount: allErrors.length,
        errors: allErrors,
        preview: resolved.slice(0, 20),
        totalRows: Array.isArray(rows) ? rows.length : 0,
      };
    }

    if (resolved.length === 0) {
      return {
        dryRun: false,
        imported: 0,
        skipped: missingErrors.length,
        errors: allErrors,
        totalRows: Array.isArray(rows) ? rows.length : 0,
      };
    }

    let imported = 0;
    await SafeQuery.transaction(async (client) => {
      for (const item of resolved) {
        // eslint-disable-next-line no-await-in-loop
        await StockLedger.applyDelta(client, {
          tenantUuid,
          businessUuid,
          productUuid: item.productUuid,
          warehouseUuid: item.warehouseUuid,
          delta: item.quantity,
          type: 'opening',
          referenceType: 'opening_import',
          notes: `Opening stock import (row ${item._rowNumber})`,
          userId,
        });
        imported += 1;
      }
    });

    return {
      dryRun: false,
      imported,
      skipped: missingErrors.length,
      errors: allErrors,
      totalRows: Array.isArray(rows) ? rows.length : 0,
    };
  }

  static async _fetchEntityRows(scope, entity) {
    const { tenantUuid, businessUuid } = scope;
    switch (entity) {
      case 'products': {
        const res = await SafeQuery.execute(`
          SELECT product_uuid, name, sku, barcode, cost_price, selling_price, mrp,
                 wholesale_price, alert_quantity, is_active, created_at::text AS created_at
          FROM catalog.products
          WHERE tenant_uuid = $1 AND business_uuid = $2
          ORDER BY created_at DESC
        `, [tenantUuid, businessUuid]);
        return res.rows || [];
      }
      case 'customers': {
        const res = await SafeQuery.execute(`
          SELECT c.user_uuid AS customer_uuid, c.customer_code, uc.first_name AS name,
                 uc.phone, uc.email, tc.opening_due, tc.credit_limit
          FROM sales.tenant_customers tc
          JOIN sales.customers c ON c.user_uuid = tc.user_uuid
          LEFT JOIN core.user_cache uc ON uc.user_uuid = tc.user_uuid
          WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2
          ORDER BY c.customer_code ASC
        `, [tenantUuid, businessUuid]);
        return res.rows || [];
      }
      case 'stock': {
        const res = await SafeQuery.execute(`
          SELECT p.sku, p.name AS product_name, w.name AS warehouse_name,
                 s.quantity, s.available_quantity
          FROM inventory.stock s
          JOIN catalog.products p ON p.product_uuid = s.product_uuid
          LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = s.warehouse_uuid
          WHERE s.tenant_uuid = $1 AND s.business_uuid = $2
          ORDER BY p.name ASC
        `, [tenantUuid, businessUuid]);
        return res.rows || [];
      }
      case 'suppliers': {
        const res = await SafeQuery.execute(`
          SELECT supplier_uuid, name, company_name, phone, mobile, email, address,
                 opening_balance, current_balance, is_active
          FROM purchasing.suppliers
          WHERE tenant_uuid = $1 AND business_uuid = $2
          ORDER BY name ASC
        `, [tenantUuid, businessUuid]);
        return res.rows || [];
      }
      case 'orders': {
        const res = await SafeQuery.execute(`
          SELECT order_uuid, order_number, order_date::text AS order_date, channel,
                 sale_type, subtotal, discount_amount, tax_amount, total_amount,
                 paid_amount, due_amount, status, payment_status
          FROM sales.orders
          WHERE tenant_uuid = $1 AND business_uuid = $2
          ORDER BY order_date DESC, id DESC
          LIMIT 2000
        `, [tenantUuid, businessUuid]);
        return res.rows || [];
      }
      case 'expenses': {
        const res = await SafeQuery.execute(`
          SELECT expense_uuid, expense_number, expense_date::text AS expense_date,
                 amount, description
          FROM finance.expenses
          WHERE tenant_uuid = $1 AND business_uuid = $2
          ORDER BY expense_date DESC, id DESC
          LIMIT 2000
        `, [tenantUuid, businessUuid]);
        return res.rows || [];
      }
      default: {
        const err = new Error('অবৈধ এক্সপোর্ট ধরন');
        err.statusCode = 400;
        throw err;
      }
    }
  }

  static async exportBusinessData(scope) {
    assertScope(scope);
    const { tenantUuid, businessUuid } = scope;
    const [bizRes, products, customers, suppliers, whRes, stock, orders, expenses, accRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT business_uuid, business_name, business_name_en, phone, email, address
         FROM business.businesses WHERE tenant_uuid = $1 AND business_uuid = $2 LIMIT 1`,
        [tenantUuid, businessUuid],
      ),
      this._fetchEntityRows(scope, 'products'),
      this._fetchEntityRows(scope, 'customers'),
      this._fetchEntityRows(scope, 'suppliers'),
      SafeQuery.execute(
        `SELECT warehouse_uuid, name, code, warehouse_type, is_primary, is_active
         FROM inventory.warehouses WHERE tenant_uuid = $1 AND business_uuid = $2 ORDER BY is_primary DESC`,
        [tenantUuid, businessUuid],
      ),
      this._fetchEntityRows(scope, 'stock'),
      this._fetchEntityRows(scope, 'orders'),
      this._fetchEntityRows(scope, 'expenses'),
      SafeQuery.execute(
        `SELECT account_uuid, account_code, account_name, account_name_bn, account_type,
                opening_balance, current_balance, is_active
         FROM finance.chart_of_accounts WHERE tenant_uuid = $1 AND business_uuid = $2 ORDER BY account_code ASC`,
        [tenantUuid, businessUuid],
      ),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      business: bizRes.rows[0] || { business_uuid: businessUuid },
      products,
      customers,
      suppliers,
      warehouses: whRes.rows || [],
      stock,
      orders,
      expenses,
      accounts: accRes.rows || [],
    };
  }

  static async exportEntityCsv(scope, entity) {
    assertScope(scope);
    if (!EXPORT_ENTITIES.includes(entity)) {
      const err = new Error('অবৈধ এক্সপোর্ট ধরন');
      err.statusCode = 400;
      throw err;
    }
    const rows = await this._fetchEntityRows(scope, entity);
    return toCsv(CSV_COLUMNS[entity], rows);
  }
}

module.exports = DataService;
module.exports.EXPORT_ENTITIES = EXPORT_ENTITIES;
module.exports.CSV_COLUMNS = CSV_COLUMNS;

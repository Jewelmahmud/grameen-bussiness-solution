const pool = require('../config/database');
const SecurityUtils = require('../utils/security');

/**
 * SaleModel - sales.orders / sales.order_items / inventory operations
 *
 * Used by /sales (POST /sales/pos, batch sync) and /pos/* routes.
 * Items are validated here and inventory deduction is transactional:
 * stock row is decremented when present (upserted otherwise) and a
 * stock movement is recorded per item.
 */
class SaleModel {
  /** Next POS-YYMMDD-##### order number for a tenant */
  static _generateOrderNumber() {
    const now = new Date();
    const stamp = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const rand = Math.floor(10000 + Math.random() * 89999);
    return `POS-${stamp}-${rand}`;
  }

  /** Resolve the tenant's primary (first active) business UUID */
  static async getPrimaryBusinessUuid(tenantUuid) {
    const result = await pool.query(
      `SELECT business_uuid
       FROM business.businesses
       WHERE tenant_uuid = $1 AND is_active = true
       ORDER BY created_at ASC
       LIMIT 1`,
      [tenantUuid],
    );
    return result.rows[0]?.business_uuid || null;
  }

  /** Resolve the tenant's primary warehouse UUID (for stock operations) */
  static async getPrimaryWarehouseUuid(tenantUuid) {
    const result = await pool.query(
      `SELECT warehouse_uuid
       FROM inventory.warehouses
       WHERE tenant_uuid = $1 AND is_active = true
       ORDER BY (is_primary DESC NULLS LAST), created_at ASC
       LIMIT 1`,
      [tenantUuid],
    );
    return result.rows[0]?.warehouse_uuid || null;
  }

  /**
   * Normalize/validate an incoming sale item.
   * Accepts the union of client shapes:
   *   { productId | product_id | productUuid } x { quantity } x { unitPrice | price }
   */
  static normalizeItem(item, index) {
    const productId = item?.product_uuid || item?.productId || item?.product_id;
    const quantity = Number(item?.quantity);
    const unitPrice = Number(item?.unit_price ?? item?.unitPrice ?? item?.price);
    const discount = Number(item?.discount ?? 0);

    if (!productId || !SecurityUtils.isValidUUID(String(productId))) {
      const err = new Error(`items[${index}].productId অবৈধ (UUID প্রয়োজন)`);
      err.statusCode = 400;
      throw err;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      const err = new Error(`items[${index}].quantity অবৈধ`);
      err.statusCode = 400;
      throw err;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      const err = new Error(`items[${index}].price অবৈধ`);
      err.statusCode = 400;
      throw err;
    }

    const subtotal = Number.isFinite(Number(item?.total_price ?? item?.subtotal))
      ? Number(item?.total_price ?? item?.subtotal)
      : quantity * unitPrice;

    return {
      productId: String(productId),
      quantity,
      unitPrice,
      discount,
      subtotal,
      total: Math.max(subtotal - discount, 0),
    };
  }

  /**
   * Create a POS sale (order). Optionally deducts inventory in the same
   * transaction and records stock movements.
   *
   * @param {Object} params
   * @param {string} params.tenantUuid
   * @param {string|null} [params.businessUuid] - defaults to tenant's primary business
   * @param {string|null} [params.warehouseUuid] - defaults to tenant's primary warehouse
   * @param {string|null} [params.userId] - auth server user UUID (cashier)
   * @param {Array}  params.items - [{ productId|product_uuid, quantity, unitPrice|price }]
   * @param {number} [params.subtotal]
   * @param {number} [params.discountAmount]
   * @param {number} [params.taxAmount]
   * @param {number|null} [params.totalAmount] - defaults to sum of item totals
   * @param {string} [params.paymentMethod] - cash | bkash | nagad | card | halkhata | Card | Cash...
   * @param {string} [params.status='completed']
   * @param {string} [params.saleType='pos']
   * @param {Object|null} [params.customerInfo] - { name, phone, email } stored in notes
   * @param {Object|null} [params.customerSelect] - { customerId } bound info
   * @param {string|null} [params.notes]
   * @param {boolean} [params.deductInventory=false]
   */
  static async createOrder(params = {}) {
    const {
      tenantUuid,
      businessUuid = null,
      warehouseUuid = null,
      userId = null,
      items = [],
      subtotal = null,
      discountAmount = 0,
      taxAmount = 0,
      totalAmount = null,
      paymentMethod = 'cash',
      status = 'completed',
      saleType = 'pos',
      customerInfo = null,
      customerId = null,
      notes = null,
      deductInventory = false,
    } = params;

    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    if (!Array.isArray(items) || items.length === 0) {
      const err = new Error('কমপক্ষে একটি আইটেম প্রয়োজন');
      err.statusCode = 400;
      throw err;
    }

    const normalizedItems = items.map((item, index) => this.normalizeItem(item, index));

    const computedSubtotal =
      subtotal !== null && Number.isFinite(Number(subtotal))
        ? Number(subtotal)
        : normalizedItems.reduce((sum, item) => sum + item.subtotal, 0);
    const computedTotal =
      totalAmount !== null && Number.isFinite(Number(totalAmount))
        ? Number(totalAmount)
        : normalizedItems.reduce((sum, item) => sum + item.total, 0) + Number(taxAmount || 0);
    const paidAmount = status === 'completed' ? computedTotal : 0;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      let businessId = businessUuid;
      if (businessId && !SecurityUtils.isValidUUID(businessId)) {
        const err = new Error('Invalid business UUID');
        err.statusCode = 400;
        throw err;
      }
      if (!businessId) {
        const bizRes = await client.query(
          `SELECT business_uuid FROM business.businesses
           WHERE tenant_uuid = $1 AND is_active = true
           ORDER BY created_at ASC LIMIT 1`,
          [tenantUuid],
        );
        businessId = bizRes.rows[0]?.business_uuid || tenantUuid; // order requires business_uuid NOT NULL
      }

      let warehouseId = warehouseUuid;
      if (warehouseId && SecurityUtils.isValidUUID(warehouseId)) {
        // keep
      } else {
        const whRes = await client.query(
          `SELECT warehouse_uuid FROM inventory.warehouses
           WHERE tenant_uuid = $1 AND is_active = true
           ORDER BY (is_primary DESC NULLS LAST), created_at ASC LIMIT 1`,
          [tenantUuid],
        );
        warehouseId = whRes.rows[0]?.warehouse_uuid || null;
      }

      if (customerId && !SecurityUtils.isValidUUID(customerId)) {
        const err = new Error('Invalid customerId');
        err.statusCode = 400;
        throw err;
      }

      const customerNote = customerInfo ? `\n[customer] ${JSON.stringify({
        name: customerInfo.name || customerInfo.customerName || null,
        phone: customerInfo.phone || customerInfo.customerPhone || null,
        email: customerInfo.email || null,
      })}` : '';

      const orderNumber = this._generateOrderNumber();
      const orderRes = await client.query(
        `INSERT INTO sales.orders (
           tenant_uuid, business_uuid, order_number, user_uuid, warehouse_uuid,
           order_date, sale_type, subtotal, discount_amount, tax_amount,
           total_amount, paid_amount, status, payment_status, notes,
           created_by_uuid
         ) VALUES (
           $1, $2, $3, $4, $5, CURRENT_DATE, $6, $7, $8, $9,
           $10, $11, $12, $13, $14, $4
         )
         RETURNING order_uuid, order_number, tenant_uuid, business_uuid,
                   subtotal, discount_amount, tax_amount, total_amount,
                   paid_amount, due_amount, status, payment_status,
                   order_date, created_at`,
        [
          tenantUuid,
          businessId,
          orderNumber,
          userId,
          warehouseId,
          saleType,
          computedSubtotal,
          Number(discountAmount || 0),
          Number(taxAmount || 0),
          computedTotal,
          paidAmount,
          status,
          status === 'completed' ? 'paid' : 'unpaid',
          `${notes || ''}${customerNote}`.trim() || null,
        ],
      );
      const order = orderRes.rows[0];

      for (const item of normalizedItems) {
        await client.query(
          `INSERT INTO sales.order_items (
             order_uuid, product_uuid, quantity, unit_price,
             discount_amount, subtotal, total
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [order.order_uuid, item.productId, item.quantity, item.unitPrice, item.discount, item.subtotal, item.total],
        );

        if (deductInventory && warehouseId) {
          await client.query(
            `INSERT INTO inventory.stock (
               tenant_uuid, business_uuid, product_uuid, warehouse_uuid, quantity
             ) VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (tenant_uuid, product_uuid, variant_uuid, warehouse_uuid)
             DO NOTHING`,
            [tenantUuid, businessId, item.productId, warehouseId, 0],
          );
          const updateRes = await client.query(
            `UPDATE inventory.stock
             SET quantity = quantity - $5, last_stock_update = CURRENT_TIMESTAMP
             WHERE tenant_uuid = $1 AND product_uuid = $3
               AND variant_uuid IS NULL AND warehouse_uuid = $4`,
            [tenantUuid, businessId, item.productId, warehouseId, item.quantity],
          );
          if (updateRes.rowCount === 0) {
            throw new Error(`স্টক আপডেট ব্যর্থ হয়েছে (productId: ${item.productId})`);
          }
          await client.query(
            `INSERT INTO inventory.stock_movements (
               tenant_uuid, product_uuid, warehouse_uuid, movement_type, quantity,
               reference_type, reference_uuid, notes, created_by_uuid
             ) VALUES ($1, $2, $3, 'sale_out', $4, 'order', $5, 'POS sale deduction', $6)`,
            [tenantUuid, item.productId, warehouseId, item.quantity, order.order_uuid, userId],
          );
        }
      }

      await client.query('COMMIT');
      return {
        ...order,
        items: normalizedItems.map((item) => ({
          product_uuid: item.productId,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          subtotal: item.subtotal,
          total: item.total,
        })),
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** List orders for a tenant */
  static async listOrders({ tenantUuid, limit = 20, offset = 0, startDate = null, endDate = null }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }

    const params = [tenantUuid];
    let where = 'WHERE o.tenant_uuid = $1';
    let idx = params.length;

    if (startDate) {
      params.push(startDate);
      where += ` AND o.order_date >= $${idx + 1}`;
      idx = params.length;
    }
    if (endDate) {
      params.push(endDate);
      where += ` AND o.order_date <= $${idx + 1}`;
    }

    params.push(Number(limit) || 20, Number(offset) || 0);

    const query = `
      SELECT
        o.order_uuid, o.order_number, o.tenant_uuid, o.business_uuid,
        o.order_date, o.sale_type, o.subtotal, o.discount_amount,
        o.tax_amount, o.total_amount, o.paid_amount, o.due_amount,
        o.status, o.payment_status, o.notes, o.created_at,
        COUNT(oi.id)::int AS item_count
      FROM sales.orders o
      LEFT JOIN sales.order_items oi ON oi.order_uuid = o.order_uuid
      ${where}
      GROUP BY o.id
      ORDER BY o.created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}
    `;
    const result = await pool.query(query, params);
    return result.rows;
  }

  /** Get one order with items, scoped to tenant */
  static async getOrderByUuid(tenantUuid, orderUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(orderUuid)) {
      const err = new Error('Invalid UUID');
      err.statusCode = 400;
      throw err;
    }
    const orderRes = await pool.query(
      `SELECT o.* FROM sales.orders o
       WHERE o.tenant_uuid = $1 AND o.order_uuid = $2 LIMIT 1`,
      [tenantUuid, orderUuid],
    );
    const order = orderRes.rows[0];
    if (!order) return null;

    const itemsRes = await pool.query(
      `SELECT oi.*, p.name AS product_name, p.sku, p.barcode
       FROM sales.order_items oi
       LEFT JOIN catalog.products p ON p.product_uuid = oi.product_uuid
       WHERE oi.order_uuid = $1
       ORDER BY oi.id ASC`,
      [orderUuid],
    );
    return { ...order, items: itemsRes.rows };
  }

  /** Update order status (and payment status accordingly) scoped to tenant */
  static async updateOrderStatus(tenantUuid, orderUuid, status) {
    const allowed = ['pending', 'completed', 'cancelled', 'refunded'];
    if (!allowed.includes(status)) {
      const err = new Error(`status অবশ্যই একটি হবে: ${allowed.join(', ')}`);
      err.statusCode = 400;
      throw err;
    }
    const result = await pool.query(
      `UPDATE sales.orders
       SET status = $3,
           payment_status = CASE WHEN $3 = 'completed' THEN 'paid'
                                 WHEN $3 = 'refunded' THEN 'refunded'
                                 ELSE payment_status END,
           updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $1 AND order_uuid = $2
       RETURNING order_uuid, order_number, status, payment_status, updated_at`,
      [tenantUuid, orderUuid, status],
    );
    return result.rows[0] || null;
  }

  /** Deduct inventory for an existing order (used by update-inventory endpoint) */
  static async deductInventoryForOrder(tenantUuid, orderUuid, userId = null) {
    const order = await this.getOrderByUuid(tenantUuid, orderUuid);
    if (!order) {
      const err = new Error('অর্ডার পাওয়া যায়নি');
      err.statusCode = 404;
      throw err;
    }

    const warehouseId =
      order.warehouse_uuid || (await this.getPrimaryWarehouseUuid(tenantUuid));
    if (!warehouseId) return { deducted: 0 };

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let deducted = 0;
      for (const existing of order.items || []) {
        const productId = existing.product_uuid;
        const quantity = Number(existing.quantity);
        if (!productId || !Number.isFinite(quantity) || quantity <= 0) continue;

        await client.query(
          `INSERT INTO inventory.stock (
             tenant_uuid, business_uuid, product_uuid, warehouse_uuid, quantity
           ) VALUES ($1, $2, $3, $4, 0)
           ON CONFLICT (tenant_uuid, product_uuid, variant_uuid, warehouse_uuid)
           DO NOTHING`,
          [tenantUuid, order.business_uuid, productId, warehouseId],
        );
        await client.query(
          `UPDATE inventory.stock
           SET quantity = quantity - $5, last_stock_update = CURRENT_TIMESTAMP
           WHERE tenant_uuid = $1 AND product_uuid = $3
             AND variant_uuid IS NULL AND warehouse_uuid = $4`,
          [tenantUuid, order.business_uuid, productId, warehouseId, quantity],
        );
        await client.query(
          `INSERT INTO inventory.stock_movements (
             tenant_uuid, product_uuid, warehouse_uuid, movement_type, quantity,
             reference_type, reference_uuid, notes, created_by_uuid
           ) VALUES ($1, $2, $3, 'sale_out', $4, 'order', $5, 'POS update-inventory', $6)`,
          [tenantUuid, productId, warehouseId, quantity, orderUuid, userId],
        );
        deducted += 1;
      }
      await client.query('COMMIT');
      return { deducted };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** Products for POS endpoints with aggregated stock (envelope-less rows) */
  static async getPosProductsWithStock({ tenantUuid, categoryUuid = null, search = null, limit = 100, offset = 0 }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    const params = [tenantUuid];
    let where = 'WHERE p.tenant_uuid = $1 AND p.is_active = true';
    let idx = params.length;

    if (categoryUuid) {
      if (!SecurityUtils.isValidUUID(categoryUuid)) {
        const err = new Error('Invalid category UUID');
        err.statusCode = 400;
        throw err;
      }
      params.push(categoryUuid);
      where += ` AND p.category_uuid = $${idx + 1}`;
      idx = params.length;
    }
    if (search) {
      const sanitized = SecurityUtils.sanitizeString(String(search), { maxLength: 255 });
      if (sanitized) {
        params.push(`%${sanitized.toLowerCase()}%`);
        where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.sku) LIKE $${params.length} OR p.barcode LIKE $${params.length})`;
      }
    }

    const query = `
      SELECT
        p.product_uuid, p.tenant_uuid, p.business_uuid, p.name, p.sku,
        p.barcode, p.category_uuid, p.brand_uuid, p.unit_uuid, p.product_type,
        p.cost_price, p.selling_price, p.mrp, p.tax_percentage, p.tax_type,
        p.track_inventory, p.alert_quantity, p.primary_image_url,
        p.expiry_date, p.batch_number,
        COALESCE(SUM(s.available_quantity), 0)::numeric AS stock_quantity
      FROM catalog.products p
      LEFT JOIN inventory.stock s
        ON s.product_uuid = p.product_uuid AND s.tenant_uuid = p.tenant_uuid AND s.variant_uuid IS NULL
      ${where}
      GROUP BY p.id
      ORDER BY p.created_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;
    params.push(Number(limit) || 100, Number(offset) || 0);
    const result = await pool.query(query, params);
    return result.rows;
  }

  /** Product lookup by barcode for a tenant (POS scan) */
  static async getPosProductByBarcode(tenantUuid, barcode) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    const result = await pool.query(
      `SELECT
        p.product_uuid, p.tenant_uuid, p.business_uuid, p.name, p.sku,
        p.barcode, p.category_uuid, p.selling_price, p.cost_price, p.mrp,
        p.tax_percentage, p.track_inventory, p.alert_quantity, p.primary_image_url,
        COALESCE(SUM(s.available_quantity), 0)::numeric AS stock_quantity
       FROM catalog.products p
       LEFT JOIN inventory.stock s
         ON s.product_uuid = p.product_uuid AND s.tenant_uuid = p.tenant_uuid AND s.variant_uuid IS NULL
       WHERE p.tenant_uuid = $1 AND p.barcode = $2
       GROUP BY p.id
       LIMIT 1`,
      [tenantUuid, String(barcode).slice(0, 100)],
    );
    return result.rows[0] || null;
  }

  /** Aggregated stock levels (optionally restricted to productUUIDs) */
  static async getStockLevels(tenantUuid, productUuids = []) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    let uuidFilter = '';
    const params = [tenantUuid];
    if (Array.isArray(productUuids) && productUuids.length > 0) {
      for (const uuid of productUuids) {
        if (!SecurityUtils.isValidUUID(String(uuid))) {
          const err = new Error('Invalid product UUID in list');
          err.statusCode = 400;
          throw err;
        }
      }
      params.push(productUuids);
      uuidFilter = `AND p.product_uuid = ANY($${params.length}::uuid[])`;
    }

    const query = `
      SELECT
        p.product_uuid AS product_id,
        p.product_uuid, p.name, p.sku, p.barcode,
        p.track_inventory,
        p.alert_quantity AS reorder_point,
        COALESCE(SUM(s.available_quantity), 0)::numeric AS stock_quantity
      FROM catalog.products p
      LEFT JOIN inventory.stock s
        ON s.product_uuid = p.product_uuid AND s.tenant_uuid = p.tenant_uuid AND s.variant_uuid IS NULL
      WHERE p.tenant_uuid = $1 AND p.is_active = true ${uuidFilter}
      GROUP BY p.id
      ORDER BY p.created_at DESC
      LIMIT 500
    `;
    const result = await pool.query(query, params);
    return result.rows;
  }

  /** Check stock availability for a quantity */
  static async checkStock(tenantUuid, productUuid, quantity) {
    const levels = await this.getStockLevels(tenantUuid, [productUuid]);
    if (!levels || levels.length === 0) {
      const err = new Error('পণ্য পাওয়া যায়নি');
      err.statusCode = 404;
      throw err;
    }
    const product = levels[0];
    const available = Number(product.stock_quantity) || 0;
    const qty = Number(quantity) || 0;
    const hasStock = product.track_inventory === false ? true : available >= qty;
    return {
      product_uuid: productUuid,
      available_quantity: available,
      requested_quantity: qty,
      has_stock: hasStock,
    };
  }

  /** Apply an inventory sync change (absolute or delta quantity) */
  static async applyInventoryChange({ tenantUuid, businessUuid, productUuid, warehouseUuid, change }) {
    const validProduct = SecurityUtils.isValidUUID(String(productUuid));
    if (!validProduct) {
      const err = new Error('Invalid product UUID');
      err.statusCode = 400;
      throw err;
    }

    let businessId = businessUuid || (await this.getPrimaryBusinessUuid(tenantUuid)) || tenantUuid;
    let warehouseId = warehouseUuid || (await this.getPrimaryWarehouseUuid(tenantUuid));
    if (!warehouseId) {
      const err = new Error('কোনো ওয়্যারহাউজ পাওয়া যায়নি - স্টক পরিবর্তন সংরক্ষণ করা যায়নি');
      err.statusCode = 400;
      throw err;
    }

    await pool.query(
      `INSERT INTO inventory.stock (
         tenant_uuid, business_uuid, product_uuid, warehouse_uuid, quantity
       ) VALUES ($1, $2, $3, $4, 0)
       ON CONFLICT (tenant_uuid, product_uuid, variant_uuid, warehouse_uuid)
       DO NOTHING`,
      [tenantUuid, businessId, productUuid, warehouseId],
    );

    if (change && change.absolute !== undefined) {
      await pool.query(
        `UPDATE inventory.stock
         SET quantity = $5, last_stock_update = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $1 AND product_uuid = $3 AND variant_uuid IS NULL AND warehouse_uuid = $4`,
        [tenantUuid, businessId, productUuid, warehouseId, Number(change.absolute) || 0],
      );
    } else {
      const delta = Number(change?.delta ?? 0);
      await pool.query(
        `UPDATE inventory.stock
         SET quantity = quantity + $5, last_stock_update = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $1 AND product_uuid = $3 AND variant_uuid IS NULL AND warehouse_uuid = $4`,
        [tenantUuid, businessId, productUuid, warehouseId, delta],
      );
    }

    await pool.query(
      `INSERT INTO inventory.stock_movements (
         tenant_uuid, product_uuid, warehouse_uuid, movement_type, quantity,
         reference_type, notes, created_by_uuid
       ) VALUES ($1, $2, $3, 'adjustment', $4, 'sync', 'POS inventory sync', $5)`,
      [tenantUuid, productUuid, warehouseId, change?.absolute !== undefined ? Number(change.absolute) : Number(change?.delta ?? 0), null],
    );
    return true;
  }

  /** Sales report between dates */
  static async getSalesReport({ tenantUuid, startDate = null, endDate = null }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    const params = [tenantUuid];
    let where = 'WHERE tenant_uuid = $1 AND status = \'completed\'';
    let idx = params.length;
    if (startDate) {
      params.push(startDate);
      where += ` AND order_date >= $${idx + 1}`;
      idx = params.length;
    }
    if (endDate) {
      params.push(endDate);
      where += ` AND order_date <= $${idx + 1}`;
    }

    const totalsRes = await pool.query(
      `SELECT COALESCE(SUM(total_amount), 0)::numeric AS total_sales,
              COUNT(*)::int AS total_transactions
       FROM sales.orders ${where}`,
      params,
    );

    const dailyRes = await pool.query(
      `SELECT order_date::date AS date,
              COALESCE(SUM(total_amount), 0)::numeric AS total_sales,
              COUNT(*)::int AS total_transactions,
              COALESCE(SUM(subtotal), 0)::numeric AS subtotal,
              COALESCE(SUM(tax_amount), 0)::numeric AS tax_amount
       FROM sales.orders ${where}
       GROUP BY order_date
       ORDER BY order_date ASC`,
      params,
    );

    return {
      total_sales: Number(totalsRes.rows[0]?.total_sales) || 0,
      total_transactions: totalsRes.rows[0]?.total_transactions || 0,
      daily: dailyRes.rows,
    };
  }

  /** Inventory movement report between dates */
  static async getInventoryMovementReport({ tenantUuid, startDate = null, endDate = null, limit = 200 }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    const params = [tenantUuid];
    let where = 'WHERE sm.tenant_uuid = $1';
    let idx = params.length;
    if (startDate) {
      params.push(startDate);
      where += ` AND sm.created_at::date >= $${idx + 1}`;
      idx = params.length;
    }
    if (endDate) {
      params.push(endDate);
      where += ` AND sm.created_at::date <= $${idx + 1}`;
    }

    const query = `
      SELECT
        sm.product_uuid, p.name AS product_name, p.sku,
        COALESCE(SUM(CASE WHEN sm.movement_type IN ('sale_out', 'adjustment_out') THEN -sm.quantity ELSE 0 END), 0)::numeric AS movement_out,
        COALESCE(SUM(CASE WHEN sm.movement_type IN ('purchase_in', 'adjustment_in') THEN sm.quantity ELSE 0 END), 0)::numeric AS movement_in,
        COUNT(sm.id)::int AS movement_count
      FROM inventory.stock_movements sm
      LEFT JOIN catalog.products p ON p.product_uuid = sm.product_uuid
      ${where}
      GROUP BY sm.product_uuid, p.name, p.sku
      ORDER BY sm.product_uuid
      LIMIT $${params.length + 1}
    `;
    params.push(Number(limit) || 200);
    const result = await pool.query(query, params);
    return result.rows;
  }
}

module.exports = SaleModel;

const pool = require('../config/database');
const SecurityUtils = require('../utils/security');
const StockLedger = require('../inventory/stockLedger');
const { computeTotals, round2, TOLERANCE } = require('../sales/saleTotals');
const { expandUnits, addMonths, normalizePhone, toDateStr, todayInDhaka } = require('../warranty/warrantyRules');
const Bookkeeper = require('../finance/bookkeeper');
const CustomerDuesModel = require('./CustomerDuesModel');
const PromotionModel = require('./PromotionModel');
const { isCreditMethod, checkCreditLimit } = require('../sales/customerDues');
const { resolveDueDate } = require('../finance/paymentTerms');
const { assertScope } = require('../utils/businessScope');
const { isSaleSql, isSaleType } = require('../sales/salesDocRules');
const { resolveSalesperson } = require('../sales/salespersons');
const { invoiceNumber } = require('../settings/businessSettingsRules');

/**
 * SaleModel - sales.orders / sales.order_items / inventory operations
 *
 * Used by /sales (POST /sales/pos, batch sync) and /pos/* routes.
 * Items are validated here and inventory deduction is transactional:
 * stock row is decremented when present (upserted otherwise) and a
 * stock movement is recorded per item.
 */
class SaleModel {
  /** Where a sale came from (sales.orders.channel). */
  static CHANNELS = Object.freeze(['store', 'pos', 'website', 'grameenbazaar', 'mobile']);

  /** Next invoice number: the business's prefix (else POS), a non-main branch's code, YYMMDD, five digits. */
  static _generateOrderNumber({ prefix = null, branchCode = null } = {}) {
    const now = new Date();
    const stamp = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const random = Math.floor(10000 + Math.random() * 89999);
    return invoiceNumber({ prefix, branchCode, stamp, random });
  }

  /** The business's invoice prefix, and the branch code when the warehouse sold from is in a non-main branch. */
  static async _numberParts(client, scope, warehouseUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await client.query(
      `SELECT s.number_prefix, br.code AS branch_code
       FROM (SELECT 1) one
       LEFT JOIN core.business_settings s ON s.tenant_uuid = $1 AND s.business_uuid = $2
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = $3 AND w.business_uuid = $2
       LEFT JOIN business.branches br ON br.branch_uuid = w.branch_uuid AND br.business_uuid = $2 AND br.is_main = false`,
      [tenantUuid, businessUuid, warehouseUuid],
    );
    return { prefix: res.rows[0]?.number_prefix || null, branchCode: res.rows[0]?.branch_code || null };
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

  /** Resolve the business's primary warehouse UUID (for stock operations) */
  static async getPrimaryWarehouseUuid(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const result = await pool.query(
      `SELECT warehouse_uuid
       FROM inventory.warehouses
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true
       ORDER BY is_primary DESC NULLS LAST, created_at ASC
       LIMIT 1`,
      [tenantUuid, businessUuid],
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

    if (!Number.isFinite(discount) || discount < 0) {
      throw Object.assign(new Error(`items[${index}].discount অবৈধ`), { statusCode: 400 });
    }
    // The line amount is always quantity x unit price; a client-sent line total must agree with it.
    const subtotal = round2(quantity * unitPrice);
    const claimed = item?.total_price ?? item?.subtotal;
    if (claimed !== undefined && claimed !== null && Number.isFinite(Number(claimed))
      && Math.abs(Number(claimed) - subtotal) > TOLERANCE) {
      throw Object.assign(new Error(`items[${index}] মোট মিলছে না (total): সার্ভারে ${subtotal}`), { statusCode: 400 });
    }
    if (discount > subtotal + TOLERANCE) {
      throw Object.assign(new Error(`items[${index}].discount লাইনের চেয়ে বেশি`), { statusCode: 400 });
    }

    return {
      productId: String(productId),
      quantity,
      unitPrice,
      discount,
      subtotal,
      total: Math.max(subtotal - discount, 0),
      serials: Array.isArray(item?.serials) ? item.serials : [],
    };
  }

  /** WAR-<base36 time>-<4 random>, unique enough per tenant (unique index backs it). */
  static _warrantyNumber() {
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
    return `WAR-${Date.now().toString(36).toUpperCase()}-${rand}`;
  }

  /**
   * Load warranty settings for the sale's products (this business's products only) and expand each line
   * into warranty units. Throws 400 before anything is written when a product is not this business's or
   * serials are missing or invalid.
   */
  static async _planWarranties(client, scope, items) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const ids = [...new Set(items.map((i) => i.productId))];
    const res = await client.query(
      `SELECT product_uuid, has_warranty, warranty_period, warranty_type, requires_serial
       FROM catalog.products WHERE tenant_uuid = $1 AND business_uuid = $3 AND product_uuid = ANY($2)`,
      [tenantUuid, ids, businessUuid],
    );
    const byId = new Map(res.rows.map((r) => [r.product_uuid, r]));
    return items.map((item, index) => {
      const product = byId.get(item.productId);
      if (!product) {
        throw Object.assign(new Error(`items[${index}]: পণ্য পাওয়া যায়নি`), { statusCode: 400 });
      }
      const { units, error } = expandUnits(item, product);
      if (error) throw Object.assign(new Error(error), { statusCode: 400 });
      return { product, units };
    });
  }

  /**
   * Create a POS sale (order). Optionally deducts inventory in the same
   * transaction and records stock movements.
   *
   * @param {Object} params
   * @param {string} params.tenantUuid
   * @param {string} params.businessUuid - the active business (controllers pass the request's scope)
   * @param {string|null} [params.warehouseUuid] - must be this business's; defaults to its primary warehouse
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
   * @param {string|null} [params.salespersonUuid] - a staff member or employee of this business
   */
  static async createOrder(params = {}) {
    const prepared = SaleModel.prepareOrder(params);
    const { tenantUuid, clientUuid } = prepared;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const order = await SaleModel.writeOrder(client, prepared);
      // A retried upload wrote nothing.
      await client.query(order.duplicate ? 'ROLLBACK' : 'COMMIT');
      return order;
    } catch (error) {
      await client.query('ROLLBACK');
      if (error && error.code === '23505' && error.constraint === 'uq_warranties_active_imei') {
        throw Object.assign(new Error('This IMEI already has an active warranty'), { statusCode: 409 });
      }
      // Two uploads of the same offline sale at once: the unique index stops the second.
      if (error && error.code === '23505' && clientUuid) {
        const existing = await SaleModel._findByClientUuid(client, tenantUuid, clientUuid);
        if (existing) return { ...existing, duplicate: true };
      }
      throw error;
    } finally {
      client.release();
    }
  }

  /** The same sale inside a transaction the caller opened and will close (conversions, deliveries). */
  static async createOrderIn(client, params = {}) {
    return SaleModel.writeOrder(client, SaleModel.prepareOrder(params));
  }

  /** Everything that can be checked without the database. */
  static prepareOrder(params = {}) {
    const {
      tenantUuid,
      businessUuid,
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
      dueDate = null,
      loyaltyRedeemPoints = 0,
      notes = null,
      deductInventory = false,
      channel = 'pos',
      clientUuid = null,
      salespersonUuid = null,
      sourceOrderUuid = null,
    } = params;

    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    const scope = assertScope({ tenantUuid, businessUuid });
    // Quotations, proformas and sales orders have their own endpoints; a sale never calls itself one.
    if (!isSaleType(saleType)) {
      throw Object.assign(new Error('এই ধরনের ডকুমেন্ট বিক্রয় হিসেবে তৈরি করা যায় না (sale_type)'), { statusCode: 400 });
    }
    if (!SaleModel.CHANNELS.includes(channel)) {
      throw Object.assign(new Error(`অবৈধ বিক্রয় চ্যানেল: ${channel}`), { statusCode: 400 });
    }
    if (clientUuid !== null && !SecurityUtils.isValidUUID(String(clientUuid))) {
      throw Object.assign(new Error('Invalid client sale id'), { statusCode: 400 });
    }
    if (!Array.isArray(items) || items.length === 0) {
      const err = new Error('কমপক্ষে একটি আইটেম প্রয়োজন');
      err.statusCode = 400;
      throw err;
    }

    const normalizedItems = items.map((item, index) => this.normalizeItem(item, index));

    const { subtotal: computedSubtotal, total: computedTotal } = computeTotals({
      items: normalizedItems,
      discountAmount,
      taxAmount,
      subtotal,
      totalAmount,
    });
    // Credit (halkhata) sale: the customer owes the whole amount, so a customer is required.
    const credit = isCreditMethod(paymentMethod);
    if (customerId && !SecurityUtils.isValidUUID(customerId)) {
      throw Object.assign(new Error('Invalid customerId'), { statusCode: 400 });
    }
    if (credit && !customerId) {
      throw Object.assign(new Error('বাকিতে বিক্রয়ের জন্য গ্রাহক বেছে নিন (customer_uuid)'), { statusCode: 400 });
    }
    const redeemPts = Number(loyaltyRedeemPoints || 0);
    if (!Number.isInteger(redeemPts) || redeemPts < 0) {
      throw Object.assign(new Error('রিডিম পয়েন্ট সঠিক নয়'), { statusCode: 400 });
    }
    if (redeemPts > 0 && !customerId) {
      throw Object.assign(new Error('পয়েন্ট রিডিম করতে গ্রাহক নির্বাচন করুন'), { statusCode: 400 });
    }
    const paidAmount = status === 'completed' && !credit ? computedTotal : 0;
    const paymentStatus = paidAmount > 0 ? 'paid' : 'unpaid';

    return {
      tenantUuid, businessUuid, scope, warehouseUuid, userId, discountAmount, taxAmount, paymentMethod, status,
      saleType, customerInfo, customerId, dueDate, notes, deductInventory, channel, clientUuid, salespersonUuid,
      normalizedItems, computedSubtotal, computedTotal, credit, redeemPts, paidAmount, paymentStatus, sourceOrderUuid,
    };
  }

  /** Writes a prepared sale on `client`: no BEGIN, COMMIT or ROLLBACK here. */
  static async writeOrder(client, prepared) {
    const {
      tenantUuid, businessUuid, scope, warehouseUuid, userId, discountAmount, taxAmount, paymentMethod, status,
      saleType, customerInfo, customerId, dueDate, notes, deductInventory, channel, clientUuid, salespersonUuid,
      normalizedItems, computedSubtotal, computedTotal, credit, redeemPts, paidAmount, paymentStatus, sourceOrderUuid,
    } = prepared;

      // Same client id = the same sale uploaded again (offline POS retry): return it unchanged.
      if (clientUuid) {
        const existing = await SaleModel._findByClientUuid(client, tenantUuid, clientUuid);
        if (existing) return { ...existing, duplicate: true };
      }

      const salesperson = await resolveSalesperson(client, scope, salespersonUuid);

      // Warranty settings and serial checks come first: a bad serial must not leave an order behind.
      const warrantyPlan = await SaleModel._planWarranties(client, scope, normalizedItems);

      // The sale belongs to the request's business, whatever business_uuid the body carried.
      const businessId = businessUuid;

      let warehouseId = warehouseUuid;
      if (warehouseId && SecurityUtils.isValidUUID(warehouseId)) {
        // A warehouse of another business (or tenant) cannot be sold from.
        const own = await client.query(
          `SELECT 1 FROM inventory.warehouses WHERE tenant_uuid = $1 AND business_uuid = $2 AND warehouse_uuid = $3`,
          [tenantUuid, businessId, warehouseId],
        );
        if (!own.rows[0]) throw Object.assign(new Error('এই গুদাম এই ব্যবসার নয়'), { statusCode: 400 });
      } else {
        const whRes = await client.query(
          `SELECT warehouse_uuid FROM inventory.warehouses
           WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true
           ORDER BY is_primary DESC NULLS LAST, created_at ASC LIMIT 1`,
          [tenantUuid, businessId],
        );
        warehouseId = whRes.rows[0]?.warehouse_uuid || null;
      }

      // Sale day by the Bangladesh calendar: the DB session may run in UTC, which would date a
      // 01:00 sale as the previous day and shorten its warranty.
      const saleDay = todayInDhaka();

      // The customer must be this shop's; a credit sale may not go above their limit.
      // Locking the customer link makes two credit sales for one customer run one after the other.
      // Only a credit sale has a due date: the one given, else the customer's term.
      let dueDay = null;
      if (customerId) {
        const current = await CustomerDuesModel.lockedDue(client, scope, customerId, { withDue: credit });
        if (!current) throw Object.assign(new Error('গ্রাহক পাওয়া যায়নি'), { statusCode: 400 });
        if (credit) {
          checkCreditLimit({ due: current.due, amount: computedTotal, limit: current.creditLimit });
          dueDay = resolveDueDate({ given: dueDate, from: saleDay, termDays: current.termDays });
        }
      }

      const customerNote = customerInfo ? `\n[customer] ${JSON.stringify({
        name: customerInfo.name || customerInfo.customerName || null,
        phone: customerInfo.phone || customerInfo.customerPhone || null,
        email: customerInfo.email || null,
      })}` : '';

      const orderNumber = SaleModel._generateOrderNumber(await SaleModel._numberParts(client, scope, warehouseId));
      const orderRes = await client.query(
        `INSERT INTO sales.orders (
           tenant_uuid, business_uuid, order_number, user_uuid, warehouse_uuid,
           order_date, sale_type, subtotal, discount_amount, tax_amount,
           total_amount, paid_amount, status, payment_status, notes,
           created_by_uuid, channel, client_uuid, payment_method, customer_uuid, due_date,
           salesperson_uuid, salesperson_name
         ) VALUES (
           $1, $2, $3, $4, $5, $18, $6, $7, $8, $9,
           $10, $11, $12, $13, $14, $4, $15, $16, $17, $19, $20,
           $21, $22
         )
         RETURNING order_uuid, order_number, tenant_uuid, business_uuid,
                   subtotal, discount_amount, tax_amount, total_amount,
                   paid_amount, due_amount, status, payment_status,
                   order_date, created_at, due_date::text AS due_date`,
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
          paymentStatus,
          `${notes || ''}${customerNote}`.trim() || null,
          channel,
          clientUuid,
          paymentMethod ? String(paymentMethod).toLowerCase().slice(0, 30) : null,
          saleDay,
          customerId || null,
          dueDay,
          salesperson?.uuid || null,
          salesperson?.name || null,
        ],
      );
      const order = orderRes.rows[0];
      // The quotation or sales order this sale came from.
      if (sourceOrderUuid) {
        await client.query('UPDATE sales.orders SET source_order_uuid = $1 WHERE order_uuid = $2', [sourceOrderUuid, order.order_uuid]);
      }
      const saleDate = saleDay;
      const rawName = customerInfo ? (customerInfo.name || customerInfo.customerName || null) : null;
      const customerName = rawName ? String(rawName).slice(0, 255) : null; // VARCHAR(255)
      const customerPhone = customerInfo ? normalizePhone(customerInfo.phone || customerInfo.customerPhone) : null;
      const itemWarranties = [];

      for (const [index, item] of normalizedItems.entries()) {
        const { product, units } = warrantyPlan[index];
        const months = units.length ? Number(product.warranty_period) : null;
        const expiry = units.length ? addMonths(saleDate, months) : null;

        const lineRes = await client.query(
          `INSERT INTO sales.order_items (
             order_uuid, product_uuid, quantity, unit_price,
             discount_amount, subtotal, total,
             has_warranty, warranty_months, warranty_expiry_date
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           RETURNING id`,
          [order.order_uuid, item.productId, item.quantity, item.unitPrice, item.discount, item.subtotal, item.total,
            units.length > 0, months, expiry],
        );
        const orderItemId = lineRes.rows[0]?.id || null;

        const created = [];
        for (const unit of units) {
          if (unit.imei) {
            // Resale of a unit whose old warranty already ran out: close the old one so the IMEI is free.
            await client.query(
              `UPDATE warranty.warranties SET status = 'expired', updated_at = CURRENT_TIMESTAMP
               WHERE tenant_uuid = $1 AND imei = $2 AND status = 'active' AND expiry_date < $3`,
              [tenantUuid, unit.imei, saleDate],
            );
          }
          const w = await client.query(
            `INSERT INTO warranty.warranties (tenant_uuid, warranty_number, order_uuid, order_item_id, customer_uuid, customer_name, customer_phone, product_uuid, serial_number, imei, warranty_type, warranty_period, start_date, expiry_date, status, created_by_uuid, business_uuid) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
             RETURNING warranty_uuid, warranty_number, expiry_date, serial_number, imei`,
            [tenantUuid, SaleModel._warrantyNumber(), order.order_uuid, orderItemId, customerId || null,
              customerName, customerPhone, item.productId, unit.serial_number, unit.imei,
              product.warranty_type || 'company', months, saleDate, expiry, 'active', userId, businessId],
          );
          created.push({ ...w.rows[0], expiry_date: toDateStr(w.rows[0].expiry_date) });
        }
        itemWarranties.push(created);

        if (deductInventory && warehouseId) {
          await StockLedger.applyDelta(client, {
            tenantUuid,
            businessUuid: businessId,
            productUuid: item.productId,
            warehouseUuid: warehouseId,
            delta: -item.quantity,
            type: 'sale',
            referenceType: 'order',
            referenceUuid: order.order_uuid,
            userId,
          });
        }
      }

      // A completed sale goes into the books in the same transaction (only for tenants with accounting).
      if (status === 'completed') {
        await Bookkeeper.recordSale(client, scope, {
          order: { ...order, order_date: saleDay }, items: normalizedItems, paymentMethod, userId,
        });
      }

      // Loyalty redeem & auto-earn in the same transaction when a customer is attached.
      let loyaltyResult = null;
      if (status === 'completed' && customerId) {
        loyaltyResult = await PromotionModel.settleOrderLoyalty(client, scope, {
          customerUuid: customerId,
          orderUuid: order.order_uuid,
          orderSubtotal: computedSubtotal,
          orderTotal: computedTotal,
          redeemPoints: redeemPts,
          userId,
        });
        if (redeemPts > 0 && Number(discountAmount || 0) + TOLERANCE < loyaltyResult.redeem_discount) {
          throw Object.assign(new Error('রিডিম ছাড়ের পরিমাণ অর্ডারের ছাড়ের সাথে মিলছে না'), { statusCode: 400 });
        }
      }

      return {
        ...order,
        ...(loyaltyResult && (loyaltyResult.redeemed_points > 0 || loyaltyResult.earned_points > 0)
          ? { loyalty: loyaltyResult }
          : {}),
        items: normalizedItems.map((item, index) => ({
          product_uuid: item.productId,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          subtotal: item.subtotal,
          total: item.total,
          warranties: itemWarranties[index],
        })),
      };
  }

  static async _findByClientUuid(client, tenantUuid, clientUuid) {
    const result = await client.query(
      `SELECT order_uuid, order_number, tenant_uuid, business_uuid, subtotal, discount_amount,
              tax_amount, total_amount, paid_amount, due_amount, status, payment_status,
              order_date, created_at, channel, due_date::text AS due_date
       FROM sales.orders WHERE tenant_uuid = $1 AND client_uuid = $2 LIMIT 1`,
      [tenantUuid, clientUuid],
    );
    return result.rows[0] || null;
  }

  /** List orders of one business */
  static async listOrders({ tenantUuid, businessUuid, limit = 20, offset = 0, startDate = null, endDate = null }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    assertScope({ tenantUuid, businessUuid });

    const params = [tenantUuid, businessUuid];
    let where = `WHERE o.tenant_uuid = $1 AND o.business_uuid = $2 AND ${isSaleSql('o')}`;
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
        o.order_date::text AS order_date, o.sale_type, o.subtotal, o.discount_amount,
        o.tax_amount, o.total_amount, o.paid_amount, o.due_amount,
        o.status, o.payment_status, o.notes, o.created_at, o.due_date::text AS due_date,
        o.payment_method, o.customer_uuid, o.salesperson_uuid, o.salesperson_name,
        NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS customer_name, uc.phone AS customer_phone,
        COUNT(oi.id)::int AS item_count
      FROM sales.orders o
      LEFT JOIN sales.order_items oi ON oi.order_uuid = o.order_uuid
      LEFT JOIN core.user_cache uc ON uc.user_uuid = o.customer_uuid
      ${where}
      GROUP BY o.id, uc.first_name, uc.last_name, uc.phone
      ORDER BY o.created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}
    `;
    const result = await pool.query(query, params);
    return result.rows;
  }

  /** Get one order with items, scoped to tenant and business */
  static async getOrderByUuid(scope, orderUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(orderUuid)) {
      const err = new Error('Invalid UUID');
      err.statusCode = 400;
      throw err;
    }
    const orderRes = await pool.query(
      `SELECT o.*, o.order_date::text AS order_date, o.due_date::text AS due_date,
              NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS customer_name, uc.phone AS customer_phone
       FROM sales.orders o
       LEFT JOIN core.user_cache uc ON uc.user_uuid = o.customer_uuid
       WHERE o.tenant_uuid = $1 AND o.business_uuid = $3 AND o.order_uuid = $2 LIMIT 1`,
      [tenantUuid, orderUuid, businessUuid],
    );
    const order = orderRes.rows[0];
    if (!order) return null;

    const itemsRes = await pool.query(
      `SELECT oi.*, p.name AS product_name, p.sku, p.barcode, p.requires_serial
       FROM sales.order_items oi
       LEFT JOIN catalog.products p ON p.product_uuid = oi.product_uuid
       WHERE oi.order_uuid = $1
       ORDER BY oi.id ASC`,
      [orderUuid],
    );
    return { ...order, items: itemsRes.rows };
  }

  /** Update order status (and payment status accordingly) scoped to tenant */
  static async updateOrderStatus(scope, orderUuid, status) {
    const { tenantUuid, businessUuid } = assertScope(scope);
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
       WHERE tenant_uuid = $1 AND order_uuid = $2 AND business_uuid = $4 AND ${isSaleSql('')}
       RETURNING order_uuid, order_number, status, payment_status, updated_at`,
      [tenantUuid, orderUuid, status, businessUuid],
    );
    return result.rows[0] || null;
  }

  /** Deduct inventory for an existing order (used by update-inventory endpoint) */
  static async deductInventoryForOrder(scope, orderUuid, userId = null) {
    const { tenantUuid } = assertScope(scope);
    const order = await this.getOrderByUuid(scope, orderUuid);
    if (!order) {
      const err = new Error('অর্ডার পাওয়া যায়নি');
      err.statusCode = 404;
      throw err;
    }
    if (!isSaleType(order.sale_type)) {
      throw Object.assign(new Error('এটি বিক্রয় নয়, তাই স্টক কমানো যাবে না'), { statusCode: 400 });
    }

    const warehouseId =
      order.warehouse_uuid || (await this.getPrimaryWarehouseUuid(scope));
    if (!warehouseId) return { deducted: 0, alreadyDeducted: false };

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Calling this twice for the same order must not deduct twice.
      if (await StockLedger.hasMovementsFor(client, tenantUuid, 'order', orderUuid)) {
        await client.query('ROLLBACK');
        return { deducted: 0, alreadyDeducted: true };
      }
      let deducted = 0;
      for (const existing of order.items || []) {
        const productId = existing.product_uuid;
        const quantity = Number(existing.quantity);
        if (!productId || !Number.isFinite(quantity) || quantity <= 0) continue;

        await StockLedger.applyDelta(client, {
          tenantUuid,
          businessUuid: order.business_uuid,
          productUuid: productId,
          warehouseUuid: warehouseId,
          delta: -quantity,
          type: 'sale',
          referenceType: 'order',
          referenceUuid: orderUuid,
          userId,
        });
        deducted += 1;
      }
      await client.query('COMMIT');
      return { deducted, alreadyDeducted: false };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** Products for POS endpoints with aggregated stock (envelope-less rows) */
  static async getPosProductsWithStock({ tenantUuid, businessUuid, categoryUuid = null, search = null, limit = 100, offset = 0 }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    assertScope({ tenantUuid, businessUuid });
    const params = [tenantUuid, businessUuid];
    let where = 'WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND p.is_active = true';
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
        p.has_warranty, p.warranty_period, p.warranty_type, p.requires_serial,
        COALESCE(SUM(s.available_quantity), 0)::numeric AS stock_quantity
      FROM catalog.products p
      LEFT JOIN inventory.stock s
        ON s.product_uuid = p.product_uuid AND s.tenant_uuid = p.tenant_uuid AND s.business_uuid = p.business_uuid AND s.variant_uuid IS NULL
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
  static async getPosProductByBarcode(scope, barcode) {
    const { tenantUuid, businessUuid } = assertScope(scope);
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
        p.has_warranty, p.warranty_period, p.warranty_type, p.requires_serial,
        COALESCE(SUM(s.available_quantity), 0)::numeric AS stock_quantity
       FROM catalog.products p
       LEFT JOIN inventory.stock s
         ON s.product_uuid = p.product_uuid AND s.tenant_uuid = p.tenant_uuid AND s.business_uuid = p.business_uuid AND s.variant_uuid IS NULL
       WHERE p.tenant_uuid = $1 AND p.business_uuid = $3 AND p.barcode = $2
       GROUP BY p.id
       LIMIT 1`,
      [tenantUuid, String(barcode).slice(0, 100), businessUuid],
    );
    return result.rows[0] || null;
  }

  /** Aggregated stock levels (optionally restricted to productUUIDs) */
  static async getStockLevels(scope, productUuids = []) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    let uuidFilter = '';
    const params = [tenantUuid, businessUuid];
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
        ON s.product_uuid = p.product_uuid AND s.tenant_uuid = p.tenant_uuid AND s.business_uuid = p.business_uuid AND s.variant_uuid IS NULL
      WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND p.is_active = true ${uuidFilter}
      GROUP BY p.id
      ORDER BY p.created_at DESC
      LIMIT 500
    `;
    const result = await pool.query(query, params);
    return result.rows;
  }

  /** Check stock availability for a quantity */
  static async checkStock(scope, productUuid, quantity) {
    const levels = await this.getStockLevels(scope, [productUuid]);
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

    const scope = assertScope({ tenantUuid, businessUuid });
    const businessId = businessUuid;
    const warehouseId = warehouseUuid || (await this.getPrimaryWarehouseUuid(scope));
    if (!warehouseId) {
      const err = new Error('কোনো ওয়্যারহাউজ পাওয়া যায়নি - স্টক পরিবর্তন সংরক্ষণ করা যায়নি');
      err.statusCode = 400;
      throw err;
    }

    const target = {
      tenantUuid,
      businessUuid: businessId,
      productUuid,
      warehouseUuid: warehouseId,
      type: 'adjustment',
      referenceType: 'sync',
      notes: 'POS inventory sync',
    };

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (warehouseUuid) {
        // A warehouse of another business (or tenant) cannot be counted here.
        const own = await client.query(
          `SELECT 1 FROM inventory.warehouses WHERE tenant_uuid = $1 AND business_uuid = $2 AND warehouse_uuid = $3`,
          [tenantUuid, businessId, warehouseUuid],
        );
        if (!own.rows[0]) throw Object.assign(new Error('এই গুদাম এই ব্যবসার নয়'), { statusCode: 400 });
      }
      if (change && change.absolute !== undefined) {
        await StockLedger.setQuantity(client, { ...target, quantity: Number(change.absolute) || 0 });
      } else {
        const delta = Number(change?.delta ?? 0);
        if (delta !== 0) await StockLedger.applyDelta(client, { ...target, delta });
      }
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** Sales report between dates */
  static async getSalesReport({ tenantUuid, businessUuid, startDate = null, endDate = null }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    assertScope({ tenantUuid, businessUuid });
    const params = [tenantUuid, businessUuid];
    let where = 'WHERE tenant_uuid = $1 AND business_uuid = $2 AND status = \'completed\'';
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
  static async getInventoryMovementReport({ tenantUuid, businessUuid, startDate = null, endDate = null, limit = 200 }) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) {
      const err = new Error('Invalid tenant UUID');
      err.statusCode = 400;
      throw err;
    }
    assertScope({ tenantUuid, businessUuid });
    const params = [tenantUuid, businessUuid];
    // Movements carry a warehouse, and a warehouse belongs to one business.
    let where = `WHERE sm.tenant_uuid = $1 AND sm.warehouse_uuid IN (
      SELECT warehouse_uuid FROM inventory.warehouses WHERE tenant_uuid = $1 AND business_uuid = $2)`;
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

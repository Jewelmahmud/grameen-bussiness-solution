const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const StockLedger = require('../inventory/stockLedger');
const { nextFinanceNumber, ensurePaymentMethod } = require('../finance/financeHelpers');
const Bookkeeper = require('../finance/bookkeeper');
const { assertScope } = require('../utils/businessScope');
const { computeFifoAgeing, aggregateAgeingReport, buildSupplierStatement } = require('../finance/ageingRules');
const { isRealDate } = require('../finance/expenseRules');
const { planRange } = require('../finance/ledgerReports');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { parseTermDays, resolveDueDate } = require('../finance/paymentTerms');
const GoodsReceiptModel = require('./GoodsReceiptModel');
const ApprovalModel = require('./ApprovalModel');
const { needsApproval } = require('../approvals/queueRules');
const { planReceipt } = require('../purchasing/documentRules');
const {
  computePurchaseTotals, checkStatusChange, checkOrderEdit, planReturn, planPayment, PAYMENT_METHODS, round2,
} = require('../purchasing/purchaseRules');
const { orderCredits, payableCap } = require('../purchasing/payables');

/** What was ordered from a supplier by this business. */
const ORDERED = `FROM purchasing.purchase_orders po
               WHERE po.tenant_uuid = s.tenant_uuid AND po.business_uuid = s.business_uuid
                 AND po.supplier_uuid = s.supplier_uuid AND po.status <> 'cancelled'`;

/** What is still owed on the order aliased po: less paid, goods sent back and debit notes. */
const PAYABLE = `GREATEST(po.total_amount - po.paid_amount
         - COALESCE((SELECT SUM(pr.total_amount) FROM purchasing.purchase_returns pr WHERE pr.po_uuid = po.po_uuid), 0)
         - COALESCE((SELECT SUM(dn.amount) FROM purchasing.debit_notes dn WHERE dn.po_uuid = po.po_uuid AND dn.status <> 'cancelled'), 0), 0) AS payable`;

/**
 * Suppliers, purchase orders, returns and supplier payments belong to one business of a tenant
 * (Phase 1, ADR-011). Every method takes a scope { tenantUuid, businessUuid } and filters / writes both.
 */
class PurchasingModel {

  // ── Helpers ──────────────────────────────────────────────────────

  /**
   * Next number for a table, counted inside the caller's transaction under a per-business lock,
   * so two documents created at once cannot get the same number.
   */
  async _nextNumber(client, scope, table, prefix) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`purchasing.${table}:${tenantUuid}:${businessUuid}`]);
    const res = await client.query(
      `SELECT COUNT(*) AS cnt FROM purchasing.${table} WHERE tenant_uuid=$1 AND business_uuid=$2`,
      [tenantUuid, businessUuid]
    );
    const date = new Date().toISOString().slice(0, 7).replace('-', ''); // YYYYMM
    const seq = String(Number(res.rows[0].cnt) + 1).padStart(4, '0');
    return `${prefix}-${date}-${seq}`;
  }

  _nextPONumber(client, scope) { return this._nextNumber(client, scope, 'purchase_orders', 'PO'); }

  _nextReturnNumber(client, scope) { return this._nextNumber(client, scope, 'purchase_returns', 'PR'); }

  // ── Suppliers ────────────────────────────────────────────────────

  async listSuppliers(scope, { search, isActive, limit = 50, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conditions = ['s.tenant_uuid = $1', 's.business_uuid = $2'];

    if (search) {
      params.push(`%${SecurityUtils.sanitizeString(search)}%`);
      conditions.push(`(s.name ILIKE $${params.length} OR s.phone ILIKE $${params.length} OR s.company_name ILIKE $${params.length})`);
    }
    if (isActive !== undefined) {
      params.push(isActive === 'true' || isActive === true);
      conditions.push(`s.is_active = $${params.length}`);
    }

    params.push(Math.min(Number(limit) || 50, 200), Number(offset) || 0);
    const q = `
      SELECT s.supplier_uuid, s.name, s.company_name, s.phone, s.mobile,
             s.email, s.address, s.city, s.district, s.contact_person,
             s.opening_balance, s.current_balance, s.is_active,
             s.payment_terms_days, s.created_at,
             (SELECT COUNT(*) ${ORDERED}) AS total_orders,
             (SELECT COALESCE(SUM(po.total_amount), 0) ${ORDERED}) AS total_amount
      FROM purchasing.suppliers s
      WHERE ${conditions.join(' AND ')}
      ORDER BY s.name
      LIMIT $${params.length - 1} OFFSET $${params.length}`;
    const result = await SafeQuery.execute(q, params);
    return result.rows.map((r) => ({ ...r, total_orders: Number(r.total_orders || 0), total_amount: Number(r.total_amount || 0) }));
  }

  async countSuppliers(scope, { search, isActive } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conditions = ['s.tenant_uuid = $1', 's.business_uuid = $2'];
    if (search) {
      params.push(`%${SecurityUtils.sanitizeString(search)}%`);
      conditions.push(`(s.name ILIKE $${params.length} OR s.phone ILIKE $${params.length} OR s.company_name ILIKE $${params.length})`);
    }
    if (isActive !== undefined) {
      params.push(isActive === 'true' || isActive === true);
      conditions.push(`s.is_active = $${params.length}`);
    }
    const result = await SafeQuery.execute(
      `SELECT COUNT(*) AS total FROM purchasing.suppliers s WHERE ${conditions.join(' AND ')}`,
      params
    );
    return Number(result.rows[0].total);
  }

  async getSupplier(scope, supplierUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(supplierUuid)) {
      const err = new Error('অবৈধ সাপ্লায়ার আইডি'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT * FROM purchasing.suppliers WHERE tenant_uuid=$1 AND business_uuid=$2 AND supplier_uuid=$3`,
      [tenantUuid, businessUuid, supplierUuid]
    );
    if (!result.rows[0]) {
      const err = new Error('সাপ্লায়ার পাওয়া যায়নি'); err.statusCode = 404; throw err;
    }
    return result.rows[0];
  }

  async createSupplier(scope, data) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const name = SecurityUtils.sanitizeString(data.name || '');
    if (!name) { const err = new Error('সাপ্লায়ারের নাম প্রয়োজন'); err.statusCode = 400; throw err; }
    const phone = SecurityUtils.sanitizePhone(data.phone || '');
    if (!phone) { const err = new Error('ফোন নম্বর প্রয়োজন'); err.statusCode = 400; throw err; }
    const termDays = parseTermDays(data.payment_terms_days) ?? null;

    const result = await SafeQuery.execute(
      `INSERT INTO purchasing.suppliers
         (tenant_uuid, business_uuid, name, company_name, email, phone, mobile, address, city, district,
          contact_person, opening_balance, current_balance, tin_number, trade_license, notes, payment_terms_days)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,$13,$14,$15,$16)
       RETURNING *`,
      [
        tenantUuid,
        businessUuid,
        name,
        SecurityUtils.sanitizeString(data.company_name || '') || null,
        data.email ? SecurityUtils.sanitizeEmail(data.email) : null,
        phone,
        data.mobile ? SecurityUtils.sanitizePhone(data.mobile) : null,
        SecurityUtils.sanitizeString(data.address || '') || null,
        SecurityUtils.sanitizeString(data.city || '') || null,
        SecurityUtils.sanitizeString(data.district || '') || null,
        SecurityUtils.sanitizeString(data.contact_person || '') || null,
        Number(data.opening_balance) || 0,
        SecurityUtils.sanitizeString(data.tin_number || '') || null,
        SecurityUtils.sanitizeString(data.trade_license || '') || null,
        SecurityUtils.sanitizeString(data.notes || '') || null,
        termDays,
      ]
    );
    return result.rows[0];
  }

  async updateSupplier(scope, supplierUuid, data) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(supplierUuid)) {
      const err = new Error('অবৈধ সাপ্লায়ার আইডি'); err.statusCode = 400; throw err;
    }
    const fields = [];
    const params = [tenantUuid, businessUuid, supplierUuid];

    const allowed = ['name','company_name','email','phone','mobile','address','city','district','contact_person','notes','is_active','tin_number','trade_license'];
    for (const key of allowed) {
      if (data[key] === undefined) continue;
      params.push(
        key === 'email'  ? SecurityUtils.sanitizeEmail(data[key]) :
        key === 'phone' || key === 'mobile' ? SecurityUtils.sanitizePhone(data[key]) :
        key === 'is_active' ? Boolean(data[key]) :
        SecurityUtils.sanitizeString(String(data[key]))
      );
      fields.push(`${key} = $${params.length}`);
    }
    const termDays = parseTermDays(data.payment_terms_days); // undefined = keep, null = no term
    if (termDays !== undefined) {
      params.push(termDays);
      fields.push(`payment_terms_days = $${params.length}`);
    }
    if (!fields.length) { const err = new Error('আপডেট করার জন্য কোনো ডেটা নেই'); err.statusCode = 400; throw err; }
    fields.push('updated_at = CURRENT_TIMESTAMP');

    const result = await SafeQuery.execute(
      `UPDATE purchasing.suppliers SET ${fields.join(', ')}
       WHERE tenant_uuid=$1 AND business_uuid=$2 AND supplier_uuid=$3 RETURNING *`,
      params
    );
    if (!result.rows[0]) { const err = new Error('সাপ্লায়ার পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return result.rows[0];
  }

  async deleteSupplier(scope, supplierUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(supplierUuid)) {
      const err = new Error('অবৈধ সাপ্লায়ার আইডি'); err.statusCode = 400; throw err;
    }
    // Orders (and their payments and returns) point at the supplier with no foreign key: deleting one
    // with history would make its orders and what is owed disappear from every list.
    const params = [tenantUuid, businessUuid, supplierUuid];
    const result = await SafeQuery.execute(
      `DELETE FROM purchasing.suppliers s
       WHERE s.tenant_uuid=$1 AND s.business_uuid=$2 AND s.supplier_uuid=$3
         AND COALESCE(s.opening_balance, 0) = 0
         AND NOT EXISTS (SELECT 1 FROM purchasing.purchase_orders po
                         WHERE po.tenant_uuid = s.tenant_uuid AND po.supplier_uuid = s.supplier_uuid)`,
      params
    );
    if (result.rowCount > 0) return;
    const kept = await SafeQuery.execute(
      `SELECT 1 FROM purchasing.suppliers WHERE tenant_uuid=$1 AND business_uuid=$2 AND supplier_uuid=$3`,
      params
    );
    if (!kept.rows.length) { const err = new Error('সাপ্লায়ার পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    const err = new Error('এই সরবরাহকারীর ক্রয় বা বাকির হিসাব আছে, তাই মুছে ফেলা যাবে না');
    err.statusCode = 409; throw err;
  }

  // ── Purchase Orders ──────────────────────────────────────────────

  async listPurchaseOrders(scope, { supplierUuid, status, startDate, endDate, limit = 20, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conditions = ['po.tenant_uuid = $1', 'po.business_uuid = $2'];

    if (supplierUuid && SecurityUtils.isValidUUID(supplierUuid)) {
      params.push(supplierUuid); conditions.push(`po.supplier_uuid = $${params.length}`);
    }
    if (status) {
      params.push(status); conditions.push(`po.status = $${params.length}`);
    }
    if (startDate) {
      params.push(startDate); conditions.push(`po.purchase_date >= $${params.length}`);
    }
    if (endDate) {
      params.push(endDate); conditions.push(`po.purchase_date <= $${params.length}`);
    }
    params.push(Math.min(Number(limit) || 20, 200), Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT po.po_uuid, po.po_number, po.purchase_date::text AS purchase_date, po.expected_delivery_date,
              po.due_date::text AS due_date,
              po.total_amount, po.paid_amount, po.due_amount,
              ${PAYABLE},
              po.status, po.payment_status,
              s.name AS supplier_name, s.phone AS supplier_phone,
              w.name AS warehouse_name
       FROM purchasing.purchase_orders po
       JOIN purchasing.suppliers s ON s.supplier_uuid = po.supplier_uuid
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = po.warehouse_uuid
       WHERE ${conditions.join(' AND ')}
       ORDER BY po.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    return result.rows;
  }

  async getPurchaseOrder(scope, poUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(poUuid)) {
      const err = new Error('অবৈধ ক্রয় আদেশ আইডি'); err.statusCode = 400; throw err;
    }
    const [poRes, itemsRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT po.*, po.purchase_date::text AS purchase_date, po.due_date::text AS due_date,
                s.name AS supplier_name, s.phone AS supplier_phone,
                w.name AS warehouse_name,
                ${PAYABLE}
         FROM purchasing.purchase_orders po
         JOIN purchasing.suppliers s ON s.supplier_uuid = po.supplier_uuid
         LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = po.warehouse_uuid
         WHERE po.tenant_uuid=$1 AND po.business_uuid=$2 AND po.po_uuid=$3`,
        [tenantUuid, businessUuid, poUuid]
      ),
      SafeQuery.execute(
        `SELECT poi.*, p.name AS product_name, p.sku,
                COALESCE((
                  SELECT SUM(pri.quantity)
                  FROM purchasing.purchase_return_items pri
                  JOIN purchasing.purchase_returns pr ON pr.return_uuid = pri.return_uuid
                  WHERE pr.po_uuid = poi.po_uuid AND pri.product_uuid = poi.product_uuid
                    AND pri.variant_uuid IS NOT DISTINCT FROM poi.variant_uuid
                ), 0) AS returned_quantity
         FROM purchasing.purchase_order_items poi
         JOIN catalog.products p ON p.product_uuid = poi.product_uuid
         WHERE poi.po_uuid=$1`,
        [poUuid]
      ),
    ]);
    if (!poRes.rows[0]) { const err = new Error('ক্রয় আদেশ পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return { ...poRes.rows[0], items: itemsRes.rows };
  }

  /**
   * @param onCreated(client, po) runs in the same transaction, after the order and its lines.
   * @param actor the staff member ordering (null for the owner); at or above the business's threshold
   *   the order waits in the approval queue and the result carries `approval`.
   */
  async createPurchaseOrder(scope, data, createdByUuid, { onCreated, actor = null } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(data.supplier_uuid)) {
      const err = new Error('সাপ্লায়ার আইডি প্রয়োজন'); err.statusCode = 400; throw err;
    }
    if (!SecurityUtils.isValidUUID(data.warehouse_uuid)) {
      const err = new Error('গুদাম আইডি প্রয়োজন'); err.statusCode = 400; throw err;
    }
    if (!Array.isArray(data.items) || data.items.length === 0) {
      const err = new Error('কমপক্ষে একটি পণ্য প্রয়োজন'); err.statusCode = 400; throw err;
    }
    const productIds = data.items.map((i) => i.product_uuid);
    if (productIds.some((id) => !SecurityUtils.isValidUUID(String(id)))) {
      const err = new Error('পণ্য আইডি অবৈধ'); err.statusCode = 400; throw err;
    }

    const upfrontMethod = data.payment_method || 'cash';
    if (Number(data.paid_amount) > 0 && !Object.prototype.hasOwnProperty.call(PAYMENT_METHODS, upfrontMethod)) {
      const err = new Error('পেমেন্ট পদ্ধতি অবৈধ (payment method)'); err.statusCode = 400; throw err;
    }

    const purchaseDate = data.purchase_date ? String(data.purchase_date).trim() : todayInDhaka();
    if (!isRealDate(purchaseDate)) {
      const err = new Error('ক্রয়ের তারিখ অবৈধ (purchase_date)'); err.statusCode = 400; throw err;
    }

    // The server works out every amount from the lines; what the client sent is ignored.
    const totals = computePurchaseTotals({
      items: data.items,
      discountAmount: data.discount_amount,
      shippingCost: data.shipping_cost,
      otherCost: data.other_cost,
      paidAmount: data.paid_amount,
    });

    return SafeQuery.transaction(async (client) => {
      // Everything the order points at must belong to this business of this tenant.
      const supplier = await client.query(
        `SELECT payment_terms_days FROM purchasing.suppliers WHERE tenant_uuid=$1 AND supplier_uuid=$2 AND business_uuid=$3`,
        [tenantUuid, data.supplier_uuid, businessUuid]
      );
      if (!supplier.rows[0]) { const err = new Error('সরবরাহকারী পাওয়া যায়নি'); err.statusCode = 400; throw err; }
      const dueDate = resolveDueDate({
        given: data.due_date, from: purchaseDate, termDays: supplier.rows[0].payment_terms_days,
      });
      await this._assertWarehouse(client, scope, data.warehouse_uuid);
      const unique = [...new Set(productIds)];
      const known = await client.query(
        `SELECT product_uuid FROM catalog.products WHERE tenant_uuid=$1 AND product_uuid = ANY($2::uuid[]) AND business_uuid=$3`,
        [tenantUuid, unique, businessUuid]
      );
      if (known.rows.length !== unique.length) {
        const err = new Error('কোনো পণ্য পাওয়া যায়নি'); err.statusCode = 400; throw err;
      }

      const rule = actor ? await ApprovalModel.ruleIn(client, scope, 'purchase_order') : null;
      const queued = needsApproval(rule, actor, totals.total);
      if (queued && totals.paidAmount > 0) {
        const err = new Error('এই ক্রয় আদেশ অনুমোদনের অপেক্ষায় থাকবে, তাই এখন অগ্রিম পরিশোধ নেওয়া যাবে না');
        err.statusCode = 400; throw err;
      }

      const poNumber = await this._nextPONumber(client, scope);

      const poRes = await client.query(
        `INSERT INTO purchasing.purchase_orders
           (tenant_uuid, po_number, supplier_uuid, warehouse_uuid, purchase_date,
            expected_delivery_date, subtotal, discount_type, discount_value,
            discount_amount, tax_amount, shipping_cost, other_cost, total_amount,
            paid_amount, notes, created_by_uuid, payment_status, business_uuid, due_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::sales.payment_status,$19,$20)
         RETURNING *, purchase_date::text AS purchase_date, due_date::text AS due_date`,
        [
          tenantUuid, poNumber,
          data.supplier_uuid, data.warehouse_uuid,
          purchaseDate,
          data.expected_delivery_date || null,
          totals.subtotal,
          data.discount_type || 'fixed',
          Number(data.discount_value) || 0,
          totals.discountAmount, totals.taxAmount, totals.shippingCost, totals.otherCost,
          totals.total,
          totals.paidAmount,
          SecurityUtils.sanitizeString(data.notes || '') || null,
          createdByUuid || null,
          totals.paymentStatus,
          businessUuid,
          dueDate,
        ]
      );
      const po = poRes.rows[0];

      // Money paid up front is a real payment, so every paid amount traces to a payment row.
      if (totals.paidAmount > 0) {
        await this._insertPayment(client, {
          scope, poUuid: po.po_uuid, supplierUuid: data.supplier_uuid, amount: totals.paidAmount,
          method: upfrontMethod, date: purchaseDate, userId: createdByUuid,
        });
      }

      await this._insertLines(client, po.po_uuid, data.items, totals);

      if (onCreated) await onCreated(client, po);
      if (!queued) return po;
      const named = await client.query(
        `SELECT name FROM purchasing.suppliers WHERE tenant_uuid=$1 AND supplier_uuid=$2 AND business_uuid=$3`,
        [tenantUuid, data.supplier_uuid, businessUuid]
      );
      const approval = await ApprovalModel.fileIn(client, scope, {
        kind: 'purchase_order', subjectUuid: po.po_uuid, subjectNumber: po.po_number,
        amount: totals.total, summary: named.rows[0]?.name || null, userId: createdByUuid || null,
      });
      return { ...po, approval };
    });
  }

  async _insertLines(client, poUuid, items, totals) {
    for (const [index, item] of items.entries()) {
      const line = totals.lines[index];
      // eslint-disable-next-line no-await-in-loop
      await client.query(
        `INSERT INTO purchasing.purchase_order_items
           (po_uuid, product_uuid, variant_uuid, quantity, received_quantity,
            unit_cost, tax_percentage, discount_percentage, subtotal, total, notes)
         VALUES ($1,$2,$3,$4,0,$5,$6,$7,$8,$9,$10)`,
        [
          poUuid, item.product_uuid,
          item.variant_uuid || null, line.quantity, line.unitCost,
          line.taxPct, line.discountPct,
          line.subtotal, line.total,
          SecurityUtils.sanitizeString(item.notes || '') || null,
        ]
      );
    }
  }

  /**
   * Replace a pending order's details and lines. Allowed only while nothing has been received, paid or
   * credited against it. The approval rule is checked again: an open request is closed and, for a staff
   * member at or above the threshold, a new one is filed for the new amount.
   */
  async updatePurchaseOrder(scope, poUuid, data = {}, userUuid = null, { actor = null } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const bad = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
    if (!SecurityUtils.isValidUUID(poUuid)) throw bad('অবৈধ ক্রয় আদেশ আইডি');
    if (!SecurityUtils.isValidUUID(data.supplier_uuid)) throw bad('সাপ্লায়ার আইডি প্রয়োজন');
    if (!SecurityUtils.isValidUUID(data.warehouse_uuid)) throw bad('গুদাম আইডি প্রয়োজন');
    if (!Array.isArray(data.items) || data.items.length === 0) throw bad('কমপক্ষে একটি পণ্য প্রয়োজন');
    const productIds = data.items.map((i) => i.product_uuid);
    if (productIds.some((id) => !SecurityUtils.isValidUUID(String(id)))) throw bad('পণ্য আইডি অবৈধ');
    const purchaseDate = data.purchase_date ? String(data.purchase_date).trim() : null;
    if (purchaseDate && !isRealDate(purchaseDate)) throw bad('ক্রয়ের তারিখ অবৈধ (purchase_date)');
    const totals = computePurchaseTotals({
      items: data.items,
      discountAmount: data.discount_amount,
      shippingCost: data.shipping_cost,
      otherCost: data.other_cost,
    });

    return SafeQuery.transaction(async (client) => {
      const found = await client.query(
        `SELECT *, purchase_date::text AS purchase_date_text FROM purchasing.purchase_orders WHERE tenant_uuid=$1 AND po_uuid=$2 AND business_uuid=$3 FOR UPDATE`,
        [tenantUuid, poUuid, businessUuid]
      );
      const po = found.rows[0];
      if (!po) throw bad('ক্রয় আদেশ পাওয়া যায়নি', 404);
      const received = await client.query(
        `SELECT COALESCE(SUM(received_quantity), 0) AS received FROM purchasing.purchase_order_items WHERE po_uuid=$1`,
        [poUuid]
      );
      const applied = await client.query(
        `SELECT COUNT(*) AS cnt FROM purchasing.advance_applications WHERE tenant_uuid=$1 AND business_uuid=$2 AND po_uuid=$3`,
        [tenantUuid, businessUuid, poUuid]
      );
      const noted = await client.query(
        `SELECT COUNT(*) AS cnt FROM purchasing.debit_notes WHERE tenant_uuid=$1 AND business_uuid=$2 AND po_uuid=$3 AND status <> 'cancelled'`,
        [tenantUuid, businessUuid, poUuid]
      );
      const check = checkOrderEdit({
        status: po.status,
        receivedAny: Number(received.rows[0]?.received || 0) > 0,
        paidAny: Number(po.paid_amount) > 0,
        advanceApplied: Number(applied.rows[0]?.cnt || 0) > 0,
        debitNoted: Number(noted.rows[0]?.cnt || 0) > 0,
      });
      if (!check.ok) throw bad(check.message, 409);

      const supplier = await client.query(
        `SELECT payment_terms_days, name FROM purchasing.suppliers WHERE tenant_uuid=$1 AND supplier_uuid=$2 AND business_uuid=$3`,
        [tenantUuid, data.supplier_uuid, businessUuid]
      );
      if (!supplier.rows[0]) throw bad('সরবরাহকারী পাওয়া যায়নি');
      await this._assertWarehouse(client, scope, data.warehouse_uuid);
      const unique = [...new Set(productIds)];
      const known = await client.query(
        `SELECT product_uuid FROM catalog.products WHERE tenant_uuid=$1 AND product_uuid = ANY($2::uuid[]) AND business_uuid=$3`,
        [tenantUuid, unique, businessUuid]
      );
      if (known.rows.length !== unique.length) throw bad('কোনো পণ্য পাওয়া যায়নি');

      const date = purchaseDate || po.purchase_date_text || todayInDhaka();
      const dueDate = resolveDueDate({ given: data.due_date, from: date, termDays: supplier.rows[0].payment_terms_days });
      const rule = actor ? await ApprovalModel.ruleIn(client, scope, 'purchase_order') : null;
      const queued = needsApproval(rule, actor, totals.total);
      const open = await ApprovalModel.pendingIn(client, scope, 'purchase_order', poUuid);
      if (open) await ApprovalModel.closeIn(client, scope, open.approval_uuid, 'cancelled', userUuid);

      const updated = await client.query(
        `UPDATE purchasing.purchase_orders
         SET supplier_uuid=$4, warehouse_uuid=$5, total_amount=$6, purchase_date=$7::date,
             expected_delivery_date=$8, subtotal=$9, discount_amount=$10, discount_value=$10, discount_type='fixed',
             tax_amount=$11, shipping_cost=$12, other_cost=$13, notes=$14, due_date=$15::date,
             updated_at=CURRENT_TIMESTAMP
         WHERE tenant_uuid=$1 AND po_uuid=$2 AND business_uuid=$3
         RETURNING *, purchase_date::text AS purchase_date, due_date::text AS due_date`,
        [
          tenantUuid, poUuid, businessUuid, data.supplier_uuid, data.warehouse_uuid, totals.total, date,
          data.expected_delivery_date || null, totals.subtotal, totals.discountAmount, totals.taxAmount,
          totals.shippingCost, totals.otherCost,
          SecurityUtils.sanitizeString(data.notes || '') || null, dueDate,
        ]
      );
      await client.query('DELETE FROM purchasing.purchase_order_items WHERE po_uuid=$1', [poUuid]);
      await this._insertLines(client, poUuid, data.items, totals);

      const saved = updated.rows[0];
      if (!queued) return saved;
      const approval = await ApprovalModel.fileIn(client, scope, {
        kind: 'purchase_order', subjectUuid: poUuid, subjectNumber: po.po_number,
        amount: totals.total, summary: supplier.rows[0].name || null, userId: userUuid,
      });
      return { ...saved, approval };
    });
  }

  /**
   * Approve or cancel an order. "received" and "partial" are set only by receiving goods, and an
   * order that already took goods in cannot be cancelled (see checkStatusChange).
   */
  async updatePurchaseOrderStatus(scope, poUuid, status) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(poUuid)) {
      const err = new Error('অবৈধ ক্রয় আদেশ আইডি'); err.statusCode = 400; throw err;
    }
    const allowed = ['pending', 'approved', 'received', 'partial', 'cancelled'];
    if (!allowed.includes(status)) {
      const err = new Error('অবৈধ স্ট্যাটাস'); err.statusCode = 400; throw err;
    }
    return SafeQuery.transaction(async (client) => {
      const poRes = await client.query(
        `SELECT * FROM purchasing.purchase_orders WHERE tenant_uuid=$1 AND po_uuid=$2 AND business_uuid=$3 FOR UPDATE`,
        [tenantUuid, poUuid, businessUuid]
      );
      const po = poRes.rows[0];
      if (!po) { const err = new Error('ক্রয় আদেশ পাওয়া যায়নি'); err.statusCode = 404; throw err; }

      const sum = await client.query(
        `SELECT COALESCE(SUM(received_quantity), 0) AS received FROM purchasing.purchase_order_items WHERE po_uuid=$1`,
        [poUuid]
      );
      const open = await ApprovalModel.pendingIn(client, scope, 'purchase_order', poUuid);
      if (open && status === 'approved') {
        const err = new Error('এটি অনুমোদনের অপেক্ষায় আছে; অনুমোদনের তালিকা থেকে সিদ্ধান্ত দিন');
        err.statusCode = 409; throw err;
      }
      const noted = status === 'cancelled' ? await orderCredits(client, scope, poUuid) : { debited: 0 };
      const check = checkStatusChange(po.status, status, {
        receivedAny: Number(sum.rows[0].received) > 0,
        paidAny: Number(po.paid_amount) > 0,
        debitNoted: noted.debited > 0,
      });
      if (!check.ok) { const err = new Error(check.message); err.statusCode = 400; throw err; }
      if (open && status === 'cancelled') await ApprovalModel.closeIn(client, scope, open.approval_uuid, 'cancelled');

      const result = await client.query(
        `UPDATE purchasing.purchase_orders SET status=$3, updated_at=CURRENT_TIMESTAMP
         WHERE tenant_uuid=$1 AND po_uuid=$2 AND business_uuid=$4 RETURNING *`,
        [tenantUuid, poUuid, status, businessUuid]
      );
      return result.rows[0];
    });
  }

  /**
   * A warehouse must belong to the active business (inventory.stock is per business).
   * Another tenant's warehouse is "not found"; another business's warehouse of the same tenant says so.
   */
  async _assertWarehouse(client, scope, warehouseUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await client.query(
      `SELECT business_uuid FROM inventory.warehouses WHERE tenant_uuid=$1 AND warehouse_uuid=$2`,
      [tenantUuid, warehouseUuid]
    );
    if (!res.rows[0]) { const err = new Error('গুদাম পাওয়া যায়নি'); err.statusCode = 400; throw err; }
    if (res.rows[0].business_uuid !== businessUuid) {
      const err = new Error('এই গুদাম এই ব্যবসার নয়'); err.statusCode = 400; throw err;
    }
  }

  // ── Goods Receipt (receive items from a PO) ──────────────────────

  /**
   * One delivery against an order: good quantities go into stock, and a goods received note records
   * good and rejected quantities. @param details { received_date?, challan_number?, note? }
   */
  async receiveGoods(scope, poUuid, items, receivedByUuid, details = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(poUuid)) {
      const err = new Error('অবৈধ ক্রয় আদেশ আইডি'); err.statusCode = 400; throw err;
    }
    if (!Array.isArray(items) || items.length === 0) {
      const err = new Error('পণ্য তালিকা প্রয়োজন'); err.statusCode = 400; throw err;
    }
    const plan = planReceipt(items, details, { today: todayInDhaka() });

    return SafeQuery.transaction(async (client) => {
      // Lock and verify the PO belongs to this business of this tenant
      const poRes = await client.query(
        `SELECT * FROM purchasing.purchase_orders WHERE tenant_uuid=$1 AND po_uuid=$2 AND business_uuid=$3 FOR UPDATE`,
        [tenantUuid, poUuid, businessUuid]
      );
      if (!poRes.rows[0]) { const err = new Error('ক্রয় আদেশ পাওয়া যায়নি'); err.statusCode = 404; throw err; }
      const po = poRes.rows[0];
      if (po.status === 'cancelled' || po.status === 'received') {
        const err = new Error(po.status === 'cancelled'
          ? 'বাতিল ক্রয় আদেশে পণ্য গ্রহণ করা যাবে না'
          : 'এই ক্রয় আদেশের সব পণ্য ইতিমধ্যে গৃহীত');
        err.statusCode = 400; throw err;
      }
      await ApprovalModel.assertNotPending(client, scope, 'purchase_order', poUuid);

      const received = [];

      for (const delivered of plan.lines) {
        const item = { product_uuid: delivered.productUuid, variant_uuid: delivered.variantUuid };
        const qty = delivered.received;

        // The item must be on this order, and cannot take in more than is still to come.
        const lineRes = await client.query(
          `SELECT id, quantity, received_quantity FROM purchasing.purchase_order_items
           WHERE po_uuid=$1 AND product_uuid=$2 AND (variant_uuid IS NOT DISTINCT FROM $3) FOR UPDATE`,
          [poUuid, item.product_uuid, item.variant_uuid || null]
        );
        const line = lineRes.rows[0];
        if (!line) { const err = new Error('পণ্যটি এই ক্রয় আদেশে নেই (not on the order)'); err.statusCode = 400; throw err; }
        const left = Number(line.quantity) - Number(line.received_quantity);
        if (qty + delivered.rejected > left + 1e-9) {
          const err = new Error(`অর্ডারের চেয়ে বেশি গ্রহণ করা যাবে না (more than ordered): বাকি ${left}`);
          err.statusCode = 400; throw err;
        }
        if (qty <= 0) continue; // all rejected: noted, but nothing comes in
        await client.query(
          `UPDATE purchasing.purchase_order_items SET received_quantity = received_quantity + $1 WHERE id = $2`,
          [qty, line.id]
        );

        // Stock changes only through the ledger (balance_after + movement in one place)
        await StockLedger.applyDelta(client, {
          tenantUuid,
          businessUuid,
          productUuid: item.product_uuid,
          variantUuid: item.variant_uuid || null,
          warehouseUuid: po.warehouse_uuid,
          delta: qty,
          type: 'purchase',
          referenceType: 'purchase_order',
          referenceUuid: poUuid,
          notes: `PO ${po.po_number} থেকে পণ্য গ্রহণ`,
          userId: receivedByUuid || null,
        });

        received.push({ product_uuid: item.product_uuid, variant_uuid: item.variant_uuid || null, quantity: qty });
      }

      // Recalculate PO status
      const allItemsRes = await client.query(
        `SELECT quantity, received_quantity FROM purchasing.purchase_order_items WHERE po_uuid=$1`,
        [poUuid]
      );
      let fullyReceived = true;
      let anyReceived = false;
      for (const row of allItemsRes.rows) {
        if (Number(row.received_quantity) > 0) anyReceived = true;
        if (Number(row.received_quantity) < Number(row.quantity)) fullyReceived = false;
      }
      const newStatus = fullyReceived ? 'received' : (anyReceived ? 'partial' : po.status);

      await client.query(
        `UPDATE purchasing.purchase_orders SET status=$3, updated_at=CURRENT_TIMESTAMP
         WHERE po_uuid=$2 AND tenant_uuid=$1 AND business_uuid=$4`,
        [tenantUuid, poUuid, newStatus, businessUuid]
      );

      // Goods received go into this business's books in the same transaction (only for tenants with accounting).
      if (received.length) {
        await Bookkeeper.recordPurchaseReceipt(client, scope, {
          po, received, userId: receivedByUuid || null, date: plan.receivedDate,
        });
      }

      const number = await this._nextNumber(client, scope, 'goods_receipts', 'GRN');
      const note = await GoodsReceiptModel.writeIn(client, scope, { number, po, plan, userId: receivedByUuid || null });

      return { po_uuid: poUuid, new_status: newStatus, items_received: items.length, ...note };
    });
  }

  // ── Supplier payments ─────────────────────────────────────────────

  /**
   * Write one finance.payments row for a purchase order. Payments need a payment method of the business, so
   * the default one for the type is created on first use. Runs inside the caller's transaction.
   */
  async _insertPayment(client, { scope, poUuid, supplierUuid, amount, method, date, transactionId = null, notes = null, userId = null }) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const methodUuid = await ensurePaymentMethod(client, scope, method);
    const paymentNumber = await nextFinanceNumber(client, scope, 'payments', 'PAY');

    const paymentDate = date || new Date().toISOString().slice(0, 10);
    const res = await client.query(
      `INSERT INTO finance.payments
         (tenant_uuid, payment_number, payment_type, reference_type, reference_uuid, supplier_uuid,
          payment_date, amount, payment_method_uuid, transaction_id, notes, created_by_uuid, business_uuid)
       VALUES ($1,$2,'paid','purchase_order',$3,$4,$5::date,$6,$7,$8,$9,$10,$11)
       RETURNING payment_uuid, payment_number, payment_date, amount, created_at`,
      [
        tenantUuid, paymentNumber, poUuid, supplierUuid,
        paymentDate, amount, methodUuid,
        transactionId ? SecurityUtils.sanitizeString(String(transactionId), { maxLength: 100 }) : null,
        notes ? SecurityUtils.sanitizeString(String(notes), { maxLength: 1000 }) : null,
        userId || null,
        businessUuid,
      ]
    );
    // Money paid to a supplier goes into the books in the same transaction (only for tenants with accounting).
    await Bookkeeper.recordSupplierPayment(client, scope, {
      paymentUuid: res.rows[0].payment_uuid, number: paymentNumber, amount, method, date: paymentDate, userId,
    });
    return res.rows[0];
  }

  /**
   * Pay a supplier against an order: one locked transaction that records the payment and moves the
   * order's paid amount and payment status. Never more than is still owed (see planPayment).
   */
  async payPurchaseOrder(scope, poUuid, data, userId, { actor = null } = {}) {
    assertScope(scope);
    return SafeQuery.transaction((client) => this.payOrderIn(client, scope, poUuid, data, userId, actor));
  }

  /**
   * The payment on the caller's transaction (also used when an approval records it). A staff member at or
   * above the business's limit pays nothing yet: the request waits and the result is { queued, approval }.
   */
  async payOrderIn(client, scope, poUuid, data, userId = null, actor = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(poUuid)) {
      const err = new Error('অবৈধ ক্রয় আদেশ আইডি'); err.statusCode = 400; throw err;
    }
    const poRes = await client.query(
      `SELECT * FROM purchasing.purchase_orders WHERE tenant_uuid=$1 AND po_uuid=$2 AND business_uuid=$3 FOR UPDATE`,
      [tenantUuid, poUuid, businessUuid]
    );
    const po = poRes.rows[0];
    if (!po) { const err = new Error('ক্রয় আদেশ পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    await ApprovalModel.assertNotPending(client, scope, 'purchase_order', poUuid);

    // The supplier too (the order first, as for debit notes): what is owed is then read with no debit note
    // or other payment of this supplier slipping in between.
    await client.query(
      `SELECT supplier_uuid FROM purchasing.suppliers WHERE tenant_uuid=$1 AND business_uuid=$2 AND supplier_uuid=$3 FOR UPDATE`,
      [tenantUuid, businessUuid, po.supplier_uuid],
    );

    const { returned, debited } = await orderCredits(client, scope, poUuid);
    const cap = await payableCap(client, scope, po.supplier_uuid);
    const plan = planPayment({ po, returnedAmount: returned, debitedAmount: debited, cap, amount: data.amount, method: data.method });

    const waiting = await ApprovalModel.queueIn(client, scope, {
      kind: 'supplier_payment', actor, amount: plan.amount, userId, subjectNumber: po.po_number, summary: 'ক্রয় আদেশের পেমেন্ট',
      payload: {
        type: 'order_payment', po_uuid: poUuid, amount: plan.amount, method: plan.method,
        payment_date: data.payment_date || null, transaction_id: data.transaction_id || null, notes: data.notes || null,
      },
    });
    if (waiting) return waiting;

    const payment = await this._insertPayment(client, {
      scope, poUuid, supplierUuid: po.supplier_uuid, amount: plan.amount, method: plan.method,
      date: data.payment_date, transactionId: data.transaction_id, notes: data.notes, userId,
    });
    const updated = await client.query(
      `UPDATE purchasing.purchase_orders
       SET paid_amount=$3, payment_status=$4::sales.payment_status, updated_at=CURRENT_TIMESTAMP
       WHERE tenant_uuid=$1 AND po_uuid=$2 AND business_uuid=$5 RETURNING *`,
      [tenantUuid, poUuid, plan.newPaid, plan.paymentStatus, businessUuid]
    );
    return { payment, order: updated.rows[0] };
  }

  async listOrderPayments(scope, poUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(poUuid)) {
      const err = new Error('অবৈধ ক্রয় আদেশ আইডি'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT p.payment_uuid, p.payment_number, p.payment_date, p.amount, p.transaction_id, p.notes, p.created_at,
              pm.name AS method_name, pm.type AS method
       FROM finance.payments p
       LEFT JOIN finance.payment_methods pm ON pm.payment_method_uuid = p.payment_method_uuid
       WHERE p.tenant_uuid = $1 AND p.business_uuid = $2
         AND p.reference_type = 'purchase_order' AND p.reference_uuid = $3
       ORDER BY p.payment_date DESC, p.created_at DESC`,
      [tenantUuid, businessUuid, poUuid]
    );
    return result.rows;
  }

  // ── Purchase Returns ─────────────────────────────────────────────

  async listPurchaseReturns(scope, { supplierUuid, status, limit = 20, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conditions = ['pr.tenant_uuid = $1', 'pr.business_uuid = $2'];
    if (supplierUuid && SecurityUtils.isValidUUID(supplierUuid)) {
      params.push(supplierUuid); conditions.push(`pr.supplier_uuid = $${params.length}`);
    }
    if (status) { params.push(status); conditions.push(`pr.status = $${params.length}`); }
    params.push(Math.min(Number(limit) || 20, 200), Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT pr.return_uuid, pr.return_number, pr.return_date::text AS return_date, pr.total_amount,
              pr.status, s.name AS supplier_name, w.name AS warehouse_name
       FROM purchasing.purchase_returns pr
       JOIN purchasing.suppliers s ON s.supplier_uuid = pr.supplier_uuid
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = pr.warehouse_uuid
       WHERE ${conditions.join(' AND ')}
       ORDER BY pr.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    return result.rows;
  }

  async createPurchaseReturn(scope, data, createdByUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(data.po_uuid)) {
      const err = new Error('ক্রয় আদেশ আইডি প্রয়োজন'); err.statusCode = 400; throw err;
    }
    return SafeQuery.transaction(async (client) => {
      const poRes = await client.query(
        `SELECT * FROM purchasing.purchase_orders WHERE tenant_uuid=$1 AND po_uuid=$2 AND business_uuid=$3 FOR UPDATE`,
        [tenantUuid, data.po_uuid, businessUuid]
      );
      if (!poRes.rows[0]) { const err = new Error('ক্রয় আদেশ পাওয়া যায়নি'); err.statusCode = 404; throw err; }
      const po = poRes.rows[0];

      // What was received and what already went back decide what may still be returned.
      const poItems = (await client.query(
        `SELECT product_uuid, variant_uuid, quantity, received_quantity, unit_cost
         FROM purchasing.purchase_order_items WHERE po_uuid=$1`,
        [data.po_uuid]
      )).rows;
      const returned = (await client.query(
        `SELECT pri.product_uuid, pri.variant_uuid, SUM(pri.quantity) AS returned
         FROM purchasing.purchase_return_items pri
         JOIN purchasing.purchase_returns pr ON pr.return_uuid = pri.return_uuid
         WHERE pr.po_uuid=$1 GROUP BY pri.product_uuid, pri.variant_uuid`,
        [data.po_uuid]
      )).rows;
      const lines = planReturn({ poItems, returned, items: data.items });

      const returnNumber = await this._nextReturnNumber(client, scope);
      const subtotal = lines.reduce((sum, l) => sum + l.subtotal, 0);

      const retRes = await client.query(
        `INSERT INTO purchasing.purchase_returns
           (tenant_uuid, return_number, po_uuid, supplier_uuid, warehouse_uuid,
            return_date, subtotal, tax_amount, total_amount, reason, notes, created_by_uuid, business_uuid)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [
          tenantUuid, returnNumber, data.po_uuid, po.supplier_uuid, po.warehouse_uuid,
          data.return_date || new Date().toISOString().slice(0, 10),
          subtotal, 0, subtotal,
          SecurityUtils.sanitizeString(data.reason || '') || null,
          SecurityUtils.sanitizeString(data.notes || '') || null,
          createdByUuid || null,
          businessUuid,
        ]
      );
      const ret = retRes.rows[0];

      for (const line of lines) {
        await client.query(
          `INSERT INTO purchasing.purchase_return_items
             (return_uuid, product_uuid, variant_uuid, quantity, unit_cost, subtotal, total, reason)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            ret.return_uuid, line.product_uuid, line.variant_uuid,
            line.quantity, line.unit_cost, line.subtotal, line.subtotal,
            line.reason ? SecurityUtils.sanitizeString(line.reason) : null,
          ]
        );
        // Stock leaves through the ledger as a negative purchase_return movement
        await StockLedger.applyDelta(client, {
          tenantUuid,
          businessUuid,
          productUuid: line.product_uuid,
          variantUuid: line.variant_uuid,
          warehouseUuid: po.warehouse_uuid,
          delta: -line.quantity,
          type: 'purchase_return',
          referenceType: 'purchase_return',
          referenceUuid: ret.return_uuid,
          notes: `ফেরত: ${returnNumber}`,
          userId: createdByUuid || null,
        });
      }
      await Bookkeeper.recordPurchaseReturn(client, scope, { ret, userId: createdByUuid || null });
      return ret;
    });
  }

  /** Supplier payables ageing as of `asOfDate`: 0-30, 31-60, 61-90, 90+ days, and what is late. */
  async listSupplierBalances(scope, { asOfDate } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const cutoff = asOfDate ? String(asOfDate).trim() : todayInDhaka();
    if (!isRealDate(cutoff)) {
      const err = new Error('তারিখ অবৈধ (as_of_date)'); err.statusCode = 400; throw err;
    }

    const [suppliersRes, ordersRes, returnsRes, paymentsRes, advancesRes, appliedRes, debitsRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT s.supplier_uuid, s.name, s.company_name, s.phone,
                s.opening_balance, s.created_at::text AS created_at
         FROM purchasing.suppliers s
         WHERE s.tenant_uuid = $1 AND s.business_uuid = $2`,
        [tenantUuid, businessUuid],
      ),
      SafeQuery.execute(
        `SELECT po.supplier_uuid, po.po_uuid, po.purchase_date::text AS date, po.due_date::text AS due_date,
                po.total_amount AS amount
         FROM purchasing.purchase_orders po
         WHERE po.tenant_uuid = $1 AND po.business_uuid = $2
           AND po.status <> 'cancelled' AND po.total_amount > 0 AND po.purchase_date <= $3::date
         ORDER BY po.purchase_date ASC, po.id ASC`,
        [tenantUuid, businessUuid, cutoff],
      ),
      SafeQuery.execute(
        `SELECT pr.supplier_uuid, pr.po_uuid, COALESCE(SUM(pr.total_amount), 0) AS return_amount
         FROM purchasing.purchase_returns pr
         WHERE pr.tenant_uuid = $1 AND pr.business_uuid = $2 AND pr.return_date <= $3::date
         GROUP BY pr.supplier_uuid, pr.po_uuid`,
        [tenantUuid, businessUuid, cutoff],
      ),
      SafeQuery.execute(
        `SELECT COALESCE(p.supplier_uuid, po.supplier_uuid) AS supplier_uuid,
                p.reference_uuid AS po_uuid,
                COALESCE(SUM(p.amount), 0) AS paid_amount
         FROM finance.payments p
         LEFT JOIN purchasing.purchase_orders po
           ON po.po_uuid = p.reference_uuid AND po.tenant_uuid = p.tenant_uuid
         WHERE p.tenant_uuid = $1 AND p.business_uuid = $2
           AND p.payment_type = 'paid' AND p.reference_type = 'purchase_order'
           AND p.payment_date <= $3::date
         GROUP BY COALESCE(p.supplier_uuid, po.supplier_uuid), p.reference_uuid`,
        [tenantUuid, businessUuid, cutoff],
      ),
      SafeQuery.execute(
        `SELECT p.supplier_uuid, COALESCE(SUM(p.amount), 0) AS advance_amount
         FROM finance.payments p
         WHERE p.tenant_uuid = $1 AND p.business_uuid = $2
           AND p.payment_type = 'paid' AND p.reference_type = 'supplier_advance'
           AND p.payment_date <= $3::date
         GROUP BY p.supplier_uuid`,
        [tenantUuid, businessUuid, cutoff],
      ),
      SafeQuery.execute(
        `SELECT a.supplier_uuid, a.po_uuid, COALESCE(SUM(a.amount), 0) AS applied_amount
         FROM purchasing.advance_applications a
         WHERE a.tenant_uuid = $1 AND a.business_uuid = $2 AND a.applied_date <= $3::date
         GROUP BY a.supplier_uuid, a.po_uuid`,
        [tenantUuid, businessUuid, cutoff],
      ),
      SafeQuery.execute(
        `SELECT dn.supplier_uuid, dn.po_uuid, COALESCE(SUM(dn.amount), 0) AS debit_amount
         FROM purchasing.debit_notes dn
         WHERE dn.tenant_uuid = $1 AND dn.business_uuid = $2 AND dn.status <> 'cancelled' AND dn.debit_date <= $3::date
         GROUP BY dn.supplier_uuid, dn.po_uuid`,
        [tenantUuid, businessUuid, cutoff],
      ),
    ]);

    const chargesBySupplier = new Map();
    (ordersRes.rows || []).forEach((o) => {
      if (!chargesBySupplier.has(o.supplier_uuid)) chargesBySupplier.set(o.supplier_uuid, []);
      chargesBySupplier.get(o.supplier_uuid).push({
        id: o.po_uuid, date: o.date, dueDate: o.due_date, amount: Number(o.amount || 0),
      });
    });

    // Returns and payments belong to their purchase order.
    const creditsBySupplier = new Map();
    const credit = (supplierUuid, poUuid, amount) => {
      if (!supplierUuid) return;
      if (!creditsBySupplier.has(supplierUuid)) creditsBySupplier.set(supplierUuid, []);
      creditsBySupplier.get(supplierUuid).push({ chargeId: poUuid, amount: Number(amount || 0) });
    };
    (returnsRes.rows || []).forEach((r) => credit(r.supplier_uuid, r.po_uuid, r.return_amount));
    (paymentsRes.rows || []).forEach((p) => credit(p.supplier_uuid, p.po_uuid, p.paid_amount));
    (debitsRes?.rows || []).forEach((d) => credit(d.supplier_uuid, d.po_uuid, d.debit_amount));
    // An applied advance pays its order; what is not applied yet stays as the supplier's advance.
    const advanceLeft = new Map();
    const addAdvance = (id, amount) => advanceLeft.set(id, round2((advanceLeft.get(id) || 0) + Number(amount || 0)));
    (advancesRes.rows || []).forEach((a) => addAdvance(a.supplier_uuid, a.advance_amount));
    (appliedRes.rows || []).forEach((a) => {
      credit(a.supplier_uuid, a.po_uuid, a.applied_amount);
      addAdvance(a.supplier_uuid, -Number(a.applied_amount || 0));
    });

    const rows = (suppliersRes.rows || []).map((s) => {
      const ageing = computeFifoAgeing({
        openingDue: Number(s.opening_balance || 0),
        openingDate: s.created_at,
        charges: chargesBySupplier.get(s.supplier_uuid) || [],
        credits: creditsBySupplier.get(s.supplier_uuid) || [],
        asOfDate: cutoff,
      });
      return {
        supplier_uuid: s.supplier_uuid,
        name: s.name || 'নাম নেই',
        company_name: s.company_name || null,
        phone: s.phone || '',
        total: ageing.total,
        current: ageing.current,
        days_31_60: ageing.days_31_60,
        days_61_90: ageing.days_61_90,
        over_90: ageing.over_90,
        oldest_unpaid_date: ageing.oldestUnpaidDate,
        overdue: ageing.overdue,
        oldest_due_date: ageing.oldestDueDate,
        advance: Math.max(0, advanceLeft.get(s.supplier_uuid) || 0),
      };
    });

    return {
      as_of_date: cutoff,
      ...aggregateAgeingReport(rows),
    };
  }

  /** One supplier's payable statement over [start, end] (POs, returns, and payments). */
  async getSupplierStatement(scope, supplierUuid, range = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(supplierUuid)) {
      const err = new Error('অবৈধ সাপ্লায়ার আইডি'); err.statusCode = 400; throw err;
    }
    const { start, end } = planRange(range, todayInDhaka());

    const supRes = await SafeQuery.execute(
      `SELECT supplier_uuid, name, company_name, phone, opening_balance
       FROM purchasing.suppliers
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND supplier_uuid = $3
       LIMIT 1`,
      [tenantUuid, businessUuid, supplierUuid],
    );
    const supplier = supRes.rows[0];
    if (!supplier) {
      const err = new Error('সাপ্লায়ার পাওয়া যায়নি'); err.statusCode = 404; throw err;
    }

    const eventsRes = await SafeQuery.execute(
      `SELECT po.purchase_date::text AS date, 'purchase_order' AS kind, po.total_amount AS amount, po.po_number AS ref, po.created_at,
              po.due_date::text AS due_date
       FROM purchasing.purchase_orders po
       WHERE po.tenant_uuid = $1 AND po.business_uuid = $4 AND po.supplier_uuid = $2
         AND po.status <> 'cancelled' AND po.purchase_date <= $3::date
       UNION ALL
       SELECT pr.return_date::text AS date, 'purchase_return' AS kind, pr.total_amount AS amount, pr.return_number AS ref, pr.created_at, NULL::text
       FROM purchasing.purchase_returns pr
       WHERE pr.tenant_uuid = $1 AND pr.business_uuid = $4 AND pr.supplier_uuid = $2
         AND pr.return_date <= $3::date
       UNION ALL
       SELECT dn.debit_date::text AS date, 'debit_note' AS kind, dn.amount AS amount, dn.debit_note_number AS ref, dn.created_at, NULL::text
       FROM purchasing.debit_notes dn
       WHERE dn.tenant_uuid = $1 AND dn.business_uuid = $4 AND dn.supplier_uuid = $2
         AND dn.status <> 'cancelled' AND dn.debit_date <= $3::date
       UNION ALL
       SELECT p.payment_date::text AS date, 'supplier_payment' AS kind, p.amount AS amount, p.payment_number AS ref, p.created_at, NULL::text
       FROM finance.payments p
       LEFT JOIN purchasing.purchase_orders po
         ON po.po_uuid = p.reference_uuid AND po.tenant_uuid = p.tenant_uuid
       WHERE p.tenant_uuid = $1 AND p.business_uuid = $4 AND p.payment_type = 'paid'
         AND p.reference_type = 'purchase_order' AND COALESCE(p.supplier_uuid, po.supplier_uuid) = $2
         AND p.payment_date <= $3::date
       UNION ALL
       SELECT p.payment_date::text AS date, 'supplier_advance' AS kind, p.amount AS amount, p.payment_number AS ref, p.created_at, NULL::text
       FROM finance.payments p
       WHERE p.tenant_uuid = $1 AND p.business_uuid = $4 AND p.payment_type = 'paid'
         AND p.reference_type = 'supplier_advance' AND p.supplier_uuid = $2
         AND p.payment_date <= $3::date`,
      [tenantUuid, supplierUuid, end, businessUuid],
    );

    const statement = buildSupplierStatement({
      openingBalance: Number(supplier.opening_balance || 0),
      events: (eventsRes.rows || []).map((e) => ({ ...e, amount: Number(e.amount || 0) })),
      start,
      end,
    });

    return {
      supplier: {
        supplier_uuid: supplier.supplier_uuid,
        name: supplier.name,
        company_name: supplier.company_name || null,
        phone: supplier.phone || '',
        opening_balance: Number(supplier.opening_balance || 0),
      },
      ...statement,
    };
  }
}

module.exports = new PurchasingModel();

const SafeQuery = require('../database/safeQuery');
const SecurityUtils = require('../utils/securityUtils');

class PurchasingModel {

  // ── Helpers ──────────────────────────────────────────────────────

  async _nextPONumber(tenantUuid) {
    const prefix = 'PO';
    const date = new Date().toISOString().slice(0, 7).replace('-', ''); // YYYYMM
    const res = await SafeQuery.execute(
      `SELECT COUNT(*) AS cnt FROM purchasing.purchase_orders WHERE tenant_uuid=$1`,
      [tenantUuid]
    );
    const seq = String(Number(res.rows[0].cnt) + 1).padStart(4, '0');
    return `${prefix}-${date}-${seq}`;
  }

  async _nextReturnNumber(tenantUuid) {
    const date = new Date().toISOString().slice(0, 7).replace('-', '');
    const res = await SafeQuery.execute(
      `SELECT COUNT(*) AS cnt FROM purchasing.purchase_returns WHERE tenant_uuid=$1`,
      [tenantUuid]
    );
    const seq = String(Number(res.rows[0].cnt) + 1).padStart(4, '0');
    return `PR-${date}-${seq}`;
  }

  // ── Suppliers ────────────────────────────────────────────────────

  async listSuppliers(tenantUuid, { search, isActive, limit = 50, offset = 0 } = {}) {
    const params = [tenantUuid];
    const conditions = ['s.tenant_uuid = $1'];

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
             s.email, s.city, s.district, s.contact_person,
             s.opening_balance, s.current_balance, s.is_active,
             s.created_at
      FROM purchasing.suppliers s
      WHERE ${conditions.join(' AND ')}
      ORDER BY s.name
      LIMIT $${params.length - 1} OFFSET $${params.length}`;
    const result = await SafeQuery.execute(q, params);
    return result.rows;
  }

  async countSuppliers(tenantUuid, { search, isActive } = {}) {
    const params = [tenantUuid];
    const conditions = ['s.tenant_uuid = $1'];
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

  async getSupplier(tenantUuid, supplierUuid) {
    if (!SecurityUtils.isValidUUID(supplierUuid)) {
      const err = new Error('অবৈধ সাপ্লায়ার আইডি'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT * FROM purchasing.suppliers WHERE tenant_uuid=$1 AND supplier_uuid=$2`,
      [tenantUuid, supplierUuid]
    );
    if (!result.rows[0]) {
      const err = new Error('সাপ্লায়ার পাওয়া যায়নি'); err.statusCode = 404; throw err;
    }
    return result.rows[0];
  }

  async createSupplier(tenantUuid, data) {
    const name = SecurityUtils.sanitizeString(data.name || '');
    if (!name) { const err = new Error('সাপ্লায়ারের নাম প্রয়োজন'); err.statusCode = 400; throw err; }
    const phone = SecurityUtils.sanitizePhone(data.phone || '');
    if (!phone) { const err = new Error('ফোন নম্বর প্রয়োজন'); err.statusCode = 400; throw err; }

    const result = await SafeQuery.execute(
      `INSERT INTO purchasing.suppliers
         (tenant_uuid, name, company_name, email, phone, mobile, address, city, district,
          contact_person, opening_balance, current_balance, tin_number, trade_license, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$13,$14)
       RETURNING *`,
      [
        tenantUuid,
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
      ]
    );
    return result.rows[0];
  }

  async updateSupplier(tenantUuid, supplierUuid, data) {
    if (!SecurityUtils.isValidUUID(supplierUuid)) {
      const err = new Error('অবৈধ সাপ্লায়ার আইডি'); err.statusCode = 400; throw err;
    }
    const fields = [];
    const params = [tenantUuid, supplierUuid];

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
    if (!fields.length) { const err = new Error('আপডেট করার জন্য কোনো ডেটা নেই'); err.statusCode = 400; throw err; }
    fields.push('updated_at = CURRENT_TIMESTAMP');

    const result = await SafeQuery.execute(
      `UPDATE purchasing.suppliers SET ${fields.join(', ')} WHERE tenant_uuid=$1 AND supplier_uuid=$2 RETURNING *`,
      params
    );
    if (!result.rows[0]) { const err = new Error('সাপ্লায়ার পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return result.rows[0];
  }

  async deleteSupplier(tenantUuid, supplierUuid) {
    if (!SecurityUtils.isValidUUID(supplierUuid)) {
      const err = new Error('অবৈধ সাপ্লায়ার আইডি'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `DELETE FROM purchasing.suppliers WHERE tenant_uuid=$1 AND supplier_uuid=$2`,
      [tenantUuid, supplierUuid]
    );
    if (result.rowCount === 0) { const err = new Error('সাপ্লায়ার পাওয়া যায়নি'); err.statusCode = 404; throw err; }
  }

  // ── Purchase Orders ──────────────────────────────────────────────

  async listPurchaseOrders(tenantUuid, { supplierUuid, status, startDate, endDate, limit = 20, offset = 0 } = {}) {
    const params = [tenantUuid];
    const conditions = ['po.tenant_uuid = $1'];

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
      `SELECT po.po_uuid, po.po_number, po.purchase_date, po.expected_delivery_date,
              po.total_amount, po.paid_amount, po.due_amount,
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

  async getPurchaseOrder(tenantUuid, poUuid) {
    if (!SecurityUtils.isValidUUID(poUuid)) {
      const err = new Error('অবৈধ ক্রয় আদেশ আইডি'); err.statusCode = 400; throw err;
    }
    const [poRes, itemsRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT po.*, s.name AS supplier_name, s.phone AS supplier_phone,
                w.name AS warehouse_name
         FROM purchasing.purchase_orders po
         JOIN purchasing.suppliers s ON s.supplier_uuid = po.supplier_uuid
         LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = po.warehouse_uuid
         WHERE po.tenant_uuid=$1 AND po.po_uuid=$2`,
        [tenantUuid, poUuid]
      ),
      SafeQuery.execute(
        `SELECT poi.*, p.name AS product_name, p.sku
         FROM purchasing.purchase_order_items poi
         JOIN catalog.products p ON p.product_uuid = poi.product_uuid
         WHERE poi.po_uuid=$1`,
        [poUuid]
      ),
    ]);
    if (!poRes.rows[0]) { const err = new Error('ক্রয় আদেশ পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return { ...poRes.rows[0], items: itemsRes.rows };
  }

  async createPurchaseOrder(tenantUuid, data, createdByUuid) {
    if (!SecurityUtils.isValidUUID(data.supplier_uuid)) {
      const err = new Error('সাপ্লায়ার আইডি প্রয়োজন'); err.statusCode = 400; throw err;
    }
    if (!SecurityUtils.isValidUUID(data.warehouse_uuid)) {
      const err = new Error('গুদাম আইডি প্রয়োজন'); err.statusCode = 400; throw err;
    }
    if (!Array.isArray(data.items) || data.items.length === 0) {
      const err = new Error('কমপক্ষে একটি পণ্য প্রয়োজন'); err.statusCode = 400; throw err;
    }

    return SafeQuery.transaction(async (client) => {
      const poNumber = await this._nextPONumber(tenantUuid);

      // Calculate totals from items
      let subtotal = 0;
      for (const item of data.items) {
        subtotal += Number(item.subtotal || (item.quantity * item.unit_cost));
      }
      const discountAmount = Number(data.discount_amount) || 0;
      const taxAmount = Number(data.tax_amount) || 0;
      const shippingCost = Number(data.shipping_cost) || 0;
      const otherCost = Number(data.other_cost) || 0;
      const totalAmount = subtotal - discountAmount + taxAmount + shippingCost + otherCost;

      const poRes = await client.query(
        `INSERT INTO purchasing.purchase_orders
           (tenant_uuid, po_number, supplier_uuid, warehouse_uuid, purchase_date,
            expected_delivery_date, subtotal, discount_type, discount_value,
            discount_amount, tax_amount, shipping_cost, other_cost, total_amount,
            paid_amount, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         RETURNING *`,
        [
          tenantUuid, poNumber,
          data.supplier_uuid, data.warehouse_uuid,
          data.purchase_date || new Date().toISOString().slice(0, 10),
          data.expected_delivery_date || null,
          subtotal,
          data.discount_type || 'fixed',
          Number(data.discount_value) || 0,
          discountAmount, taxAmount, shippingCost, otherCost,
          totalAmount,
          Number(data.paid_amount) || 0,
          SecurityUtils.sanitizeString(data.notes || '') || null,
          createdByUuid || null,
        ]
      );
      const po = poRes.rows[0];

      for (const item of data.items) {
        const qty = Number(item.quantity);
        const unitCost = Number(item.unit_cost);
        const itemSubtotal = qty * unitCost * (1 - (Number(item.discount_percentage) || 0) / 100);
        const itemTotal = itemSubtotal * (1 + (Number(item.tax_percentage) || 0) / 100);
        await client.query(
          `INSERT INTO purchasing.purchase_order_items
             (po_uuid, product_uuid, variant_uuid, quantity, received_quantity,
              unit_cost, tax_percentage, discount_percentage, subtotal, total, notes)
           VALUES ($1,$2,$3,$4,0,$5,$6,$7,$8,$9,$10)`,
          [
            po.po_uuid, item.product_uuid,
            item.variant_uuid || null, qty, unitCost,
            Number(item.tax_percentage) || 0,
            Number(item.discount_percentage) || 0,
            itemSubtotal, itemTotal,
            SecurityUtils.sanitizeString(item.notes || '') || null,
          ]
        );
      }

      return po;
    });
  }

  async updatePurchaseOrderStatus(tenantUuid, poUuid, status) {
    if (!SecurityUtils.isValidUUID(poUuid)) {
      const err = new Error('অবৈধ ক্রয় আদেশ আইডি'); err.statusCode = 400; throw err;
    }
    const allowed = ['pending', 'approved', 'received', 'partial', 'cancelled'];
    if (!allowed.includes(status)) {
      const err = new Error('অবৈধ স্ট্যাটাস'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `UPDATE purchasing.purchase_orders SET status=$3, updated_at=CURRENT_TIMESTAMP
       WHERE tenant_uuid=$1 AND po_uuid=$2 RETURNING *`,
      [tenantUuid, poUuid, status]
    );
    if (!result.rows[0]) { const err = new Error('ক্রয় আদেশ পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return result.rows[0];
  }

  // ── Goods Receipt (receive items from a PO) ──────────────────────

  async receiveGoods(tenantUuid, poUuid, items, receivedByUuid) {
    if (!SecurityUtils.isValidUUID(poUuid)) {
      const err = new Error('অবৈধ ক্রয় আদেশ আইডি'); err.statusCode = 400; throw err;
    }
    if (!Array.isArray(items) || items.length === 0) {
      const err = new Error('পণ্য তালিকা প্রয়োজন'); err.statusCode = 400; throw err;
    }

    return SafeQuery.transaction(async (client) => {
      // Lock and verify PO belongs to tenant
      const poRes = await client.query(
        `SELECT * FROM purchasing.purchase_orders WHERE tenant_uuid=$1 AND po_uuid=$2 FOR UPDATE`,
        [tenantUuid, poUuid]
      );
      if (!poRes.rows[0]) { const err = new Error('ক্রয় আদেশ পাওয়া যায়নি'); err.statusCode = 404; throw err; }
      const po = poRes.rows[0];
      if (po.status === 'cancelled') {
        const err = new Error('বাতিল ক্রয় আদেশে পণ্য গ্রহণ করা যাবে না'); err.statusCode = 400; throw err;
      }

      let totalReceived = 0;
      let totalOrdered = 0;

      for (const item of items) {
        const qty = Number(item.received_quantity);
        if (!qty || qty <= 0) continue;

        // Update received_quantity on PO item
        const itemRes = await client.query(
          `UPDATE purchasing.purchase_order_items
           SET received_quantity = received_quantity + $1
           WHERE po_uuid = $2 AND product_uuid = $3
             AND (variant_uuid IS NOT DISTINCT FROM $4)
           RETURNING *`,
          [qty, poUuid, item.product_uuid, item.variant_uuid || null]
        );
        if (!itemRes.rows[0]) continue;

        // Update or insert inventory stock
        const existing = await client.query(
          `SELECT stock_uuid FROM inventory.stock
           WHERE tenant_uuid=$1 AND product_uuid=$2 AND warehouse_uuid=$3
             AND (variant_uuid IS NOT DISTINCT FROM $4)`,
          [tenantUuid, item.product_uuid, po.warehouse_uuid, item.variant_uuid || null]
        );
        if (existing.rows[0]) {
          await client.query(
            `UPDATE inventory.stock
             SET quantity_on_hand = quantity_on_hand + $1, updated_at = CURRENT_TIMESTAMP
             WHERE stock_uuid = $2`,
            [qty, existing.rows[0].stock_uuid]
          );
        } else {
          await client.query(
            `INSERT INTO inventory.stock
               (tenant_uuid, product_uuid, variant_uuid, warehouse_uuid, quantity_on_hand)
             VALUES ($1,$2,$3,$4,$5)`,
            [tenantUuid, item.product_uuid, item.variant_uuid || null, po.warehouse_uuid, qty]
          );
        }

        // Record stock movement
        await client.query(
          `INSERT INTO inventory.stock_movements
             (tenant_uuid, product_uuid, variant_uuid, warehouse_uuid, movement_type,
              quantity, reference_type, reference_uuid, notes, created_by_uuid)
           VALUES ($1,$2,$3,$4,'purchase',$5,'purchase_order',$6,$7,$8)`,
          [
            tenantUuid, item.product_uuid, item.variant_uuid || null,
            po.warehouse_uuid, qty, poUuid,
            `PO ${po.po_number} থেকে পণ্য গ্রহণ`,
            receivedByUuid || null,
          ]
        );

        totalReceived += qty;
      }

      // Recalculate PO status
      const allItemsRes = await client.query(
        `SELECT quantity, received_quantity FROM purchasing.purchase_order_items WHERE po_uuid=$1`,
        [poUuid]
      );
      let fullyReceived = true;
      let anyReceived = false;
      for (const row of allItemsRes.rows) {
        totalOrdered += Number(row.quantity);
        if (Number(row.received_quantity) > 0) anyReceived = true;
        if (Number(row.received_quantity) < Number(row.quantity)) fullyReceived = false;
      }
      const newStatus = fullyReceived ? 'received' : (anyReceived ? 'partial' : po.status);

      await client.query(
        `UPDATE purchasing.purchase_orders SET status=$3, updated_at=CURRENT_TIMESTAMP
         WHERE po_uuid=$2 AND tenant_uuid=$1`,
        [tenantUuid, poUuid, newStatus]
      );

      return { po_uuid: poUuid, new_status: newStatus, items_received: items.length };
    });
  }

  // ── Purchase Returns ─────────────────────────────────────────────

  async listPurchaseReturns(tenantUuid, { supplierUuid, status, limit = 20, offset = 0 } = {}) {
    const params = [tenantUuid];
    const conditions = ['pr.tenant_uuid = $1'];
    if (supplierUuid && SecurityUtils.isValidUUID(supplierUuid)) {
      params.push(supplierUuid); conditions.push(`pr.supplier_uuid = $${params.length}`);
    }
    if (status) { params.push(status); conditions.push(`pr.status = $${params.length}`); }
    params.push(Math.min(Number(limit) || 20, 200), Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT pr.return_uuid, pr.return_number, pr.return_date, pr.total_amount,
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

  async createPurchaseReturn(tenantUuid, data, createdByUuid) {
    if (!SecurityUtils.isValidUUID(data.po_uuid)) {
      const err = new Error('ক্রয় আদেশ আইডি প্রয়োজন'); err.statusCode = 400; throw err;
    }
    return SafeQuery.transaction(async (client) => {
      const poRes = await client.query(
        `SELECT * FROM purchasing.purchase_orders WHERE tenant_uuid=$1 AND po_uuid=$2`,
        [tenantUuid, data.po_uuid]
      );
      if (!poRes.rows[0]) { const err = new Error('ক্রয় আদেশ পাওয়া যায়নি'); err.statusCode = 404; throw err; }
      const po = poRes.rows[0];

      const returnNumber = await this._nextReturnNumber(tenantUuid);
      let subtotal = 0;
      for (const item of (data.items || [])) {
        subtotal += Number(item.quantity) * Number(item.unit_cost);
      }
      const totalAmount = subtotal + (Number(data.tax_amount) || 0);

      const retRes = await client.query(
        `INSERT INTO purchasing.purchase_returns
           (tenant_uuid, return_number, po_uuid, supplier_uuid, warehouse_uuid,
            return_date, subtotal, tax_amount, total_amount, reason, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [
          tenantUuid, returnNumber, data.po_uuid, po.supplier_uuid, po.warehouse_uuid,
          data.return_date || new Date().toISOString().slice(0, 10),
          subtotal, Number(data.tax_amount) || 0, totalAmount,
          SecurityUtils.sanitizeString(data.reason || '') || null,
          SecurityUtils.sanitizeString(data.notes || '') || null,
          createdByUuid || null,
        ]
      );
      const ret = retRes.rows[0];

      for (const item of (data.items || [])) {
        const qty = Number(item.quantity);
        const unitCost = Number(item.unit_cost);
        await client.query(
          `INSERT INTO purchasing.purchase_return_items
             (return_uuid, product_uuid, variant_uuid, quantity, unit_cost, subtotal, total, reason)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            ret.return_uuid, item.product_uuid, item.variant_uuid || null,
            qty, unitCost, qty * unitCost, qty * unitCost,
            SecurityUtils.sanitizeString(item.reason || '') || null,
          ]
        );
        // Deduct from stock
        await client.query(
          `UPDATE inventory.stock
           SET quantity_on_hand = GREATEST(0, quantity_on_hand - $1)
           WHERE tenant_uuid=$2 AND product_uuid=$3 AND warehouse_uuid=$4
             AND (variant_uuid IS NOT DISTINCT FROM $5)`,
          [qty, tenantUuid, item.product_uuid, po.warehouse_uuid, item.variant_uuid || null]
        );
        await client.query(
          `INSERT INTO inventory.stock_movements
             (tenant_uuid, product_uuid, variant_uuid, warehouse_uuid, movement_type,
              quantity, reference_type, reference_uuid, notes, created_by_uuid)
           VALUES ($1,$2,$3,$4,'return',$5,'purchase_return',$6,$7,$8)`,
          [
            tenantUuid, item.product_uuid, item.variant_uuid || null,
            po.warehouse_uuid, -qty, ret.return_uuid,
            `ফেরত: ${returnNumber}`,
            createdByUuid || null,
          ]
        );
      }
      return ret;
    });
  }
}

module.exports = new PurchasingModel();

const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');

class InventoryModel {
  // ─── Warehouses ────────────────────────────────────────────────────────────

  static async listWarehouses(tenantUuid, { isActive } = {}) {
    const params = [tenantUuid];
    let where = 'WHERE w.tenant_uuid = $1';
    if (isActive !== undefined) {
      params.push(isActive);
      where += ` AND w.is_active = $${params.length}`;
    }
    const result = await SafeQuery.execute(
      `SELECT w.warehouse_uuid, w.name, w.code, w.warehouse_type,
              w.address, w.city, w.district, w.phone,
              w.manager_uuid, w.is_active, w.is_primary,
              w.created_at, w.updated_at
       FROM inventory.warehouses w
       ${where}
       ORDER BY w.is_primary DESC, w.name`,
      params,
    );
    return result.rows;
  }

  static async getWarehouse(tenantUuid, warehouseUuid) {
    if (!SecurityUtils.isValidUUID(warehouseUuid)) {
      const err = new Error('অবৈধ গুদাম UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT warehouse_uuid, name, code, warehouse_type, address, city, district,
              phone, manager_uuid, is_active, is_primary, created_at, updated_at
       FROM inventory.warehouses
       WHERE tenant_uuid = $1 AND warehouse_uuid = $2
       LIMIT 1`,
      [tenantUuid, warehouseUuid],
    );
    return result.rows[0] || null;
  }

  static async _generateWarehouseCode(tenantUuid) {
    const result = await SafeQuery.execute(
      `SELECT COUNT(*) AS cnt FROM inventory.warehouses WHERE tenant_uuid = $1`,
      [tenantUuid],
    );
    const n = Number(result.rows[0]?.cnt || 0) + 1;
    return `WH-${String(n).padStart(3, '0')}`;
  }

  static async createWarehouse(tenantUuid, data = {}, createdByUuid = null) {
    const name = SecurityUtils.sanitizeString(data.name || '', { maxLength: 255 });
    if (!name) { const err = new Error('গুদামের নাম প্রয়োজন'); err.statusCode = 400; throw err; }

    const code = data.code
      ? SecurityUtils.sanitizeString(data.code, { maxLength: 50 }).toUpperCase()
      : await this._generateWarehouseCode(tenantUuid);

    const warehouseType = ['storage', 'shop', 'office', 'other'].includes(data.warehouse_type)
      ? data.warehouse_type : 'storage';

    const result = await SafeQuery.execute(
      `INSERT INTO inventory.warehouses
         (tenant_uuid, business_uuid, name, code, warehouse_type,
          address, city, district, phone, manager_uuid, is_active, is_primary)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING warehouse_uuid, name, code, warehouse_type, address, city, district,
                 phone, manager_uuid, is_active, is_primary, created_at, updated_at`,
      [
        tenantUuid,
        data.business_uuid && SecurityUtils.isValidUUID(data.business_uuid) ? data.business_uuid : null,
        name,
        code,
        warehouseType,
        data.address ? SecurityUtils.sanitizeString(data.address, { maxLength: 500 }) : null,
        data.city ? SecurityUtils.sanitizeString(data.city, { maxLength: 100 }) : null,
        data.district ? SecurityUtils.sanitizeString(data.district, { maxLength: 100 }) : null,
        data.phone ? SecurityUtils.sanitizePhone(data.phone) : null,
        data.manager_uuid && SecurityUtils.isValidUUID(data.manager_uuid) ? data.manager_uuid : null,
        data.is_active !== undefined ? Boolean(data.is_active) : true,
        Boolean(data.is_primary),
      ],
    );
    return result.rows[0];
  }

  static async updateWarehouse(tenantUuid, warehouseUuid, data = {}) {
    if (!SecurityUtils.isValidUUID(warehouseUuid)) {
      const err = new Error('অবৈধ গুদাম UUID'); err.statusCode = 400; throw err;
    }
    const fields = []; const params = []; let idx = 1;

    const push = (col, val) => { fields.push(`${col} = $${idx++}`); params.push(val); };

    if (data.name !== undefined) push('name', SecurityUtils.sanitizeString(data.name, { maxLength: 255 }));
    if (data.code !== undefined) push('code', SecurityUtils.sanitizeString(data.code, { maxLength: 50 }).toUpperCase());
    if (data.warehouse_type !== undefined && ['storage', 'shop', 'office', 'other'].includes(data.warehouse_type)) push('warehouse_type', data.warehouse_type);
    if (data.address !== undefined) push('address', data.address ? SecurityUtils.sanitizeString(data.address, { maxLength: 500 }) : null);
    if (data.city !== undefined) push('city', data.city ? SecurityUtils.sanitizeString(data.city, { maxLength: 100 }) : null);
    if (data.district !== undefined) push('district', data.district ? SecurityUtils.sanitizeString(data.district, { maxLength: 100 }) : null);
    if (data.phone !== undefined) push('phone', data.phone ? SecurityUtils.sanitizePhone(data.phone) : null);
    if (data.manager_uuid !== undefined) push('manager_uuid', data.manager_uuid && SecurityUtils.isValidUUID(data.manager_uuid) ? data.manager_uuid : null);
    if (data.is_active !== undefined) push('is_active', Boolean(data.is_active));
    if (data.is_primary !== undefined) push('is_primary', Boolean(data.is_primary));

    if (fields.length === 0) return this.getWarehouse(tenantUuid, warehouseUuid);
    fields.push('updated_at = CURRENT_TIMESTAMP');
    params.push(tenantUuid); params.push(warehouseUuid);

    const result = await SafeQuery.execute(
      `UPDATE inventory.warehouses SET ${fields.join(', ')}
       WHERE tenant_uuid = $${idx} AND warehouse_uuid = $${idx + 1}
       RETURNING warehouse_uuid, name, code, warehouse_type, address, city, district,
                 phone, manager_uuid, is_active, is_primary, created_at, updated_at`,
      params,
    );
    return result.rows[0] || null;
  }

  static async deleteWarehouse(tenantUuid, warehouseUuid) {
    if (!SecurityUtils.isValidUUID(warehouseUuid)) {
      const err = new Error('অবৈধ গুদাম UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `DELETE FROM inventory.warehouses WHERE tenant_uuid = $1 AND warehouse_uuid = $2`,
      [tenantUuid, warehouseUuid],
    );
    if (!result.rowCount) { const err = new Error('গুদাম পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return true;
  }

  // ─── Stock ─────────────────────────────────────────────────────────────────

  static async getStockList(tenantUuid, { warehouseUuid, productUuid, showLowStock, limit = 50, offset = 0 } = {}) {
    const params = [tenantUuid];
    const conds = ['s.tenant_uuid = $1'];

    if (warehouseUuid && SecurityUtils.isValidUUID(warehouseUuid)) {
      params.push(warehouseUuid); conds.push(`s.warehouse_uuid = $${params.length}`);
    }
    if (productUuid && SecurityUtils.isValidUUID(productUuid)) {
      params.push(productUuid); conds.push(`s.product_uuid = $${params.length}`);
    }
    if (showLowStock) {
      conds.push(`s.available_quantity <= COALESCE(p.reorder_point, 0)`);
    }

    params.push(Math.min(Number(limit) || 50, 500));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT s.product_uuid, s.variant_uuid, s.warehouse_uuid,
              s.quantity, s.reserved_quantity, s.available_quantity,
              p.name AS product_name, p.sku, p.barcode,
              w.name AS warehouse_name, w.code AS warehouse_code
       FROM inventory.stock s
       LEFT JOIN catalog.products p ON p.product_uuid = s.product_uuid
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = s.warehouse_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY p.name
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows;
  }

  static async getStockItem(tenantUuid, productUuid, warehouseUuid) {
    if (!SecurityUtils.isValidUUID(productUuid)) {
      const err = new Error('অবৈধ পণ্য UUID'); err.statusCode = 400; throw err;
    }
    const params = [tenantUuid, productUuid];
    let where = 'WHERE s.tenant_uuid = $1 AND s.product_uuid = $2';
    if (warehouseUuid && SecurityUtils.isValidUUID(warehouseUuid)) {
      params.push(warehouseUuid); where += ` AND s.warehouse_uuid = $${params.length}`;
    }

    const result = await SafeQuery.execute(
      `SELECT s.product_uuid, s.variant_uuid, s.warehouse_uuid,
              s.quantity, s.reserved_quantity, s.available_quantity,
              p.name AS product_name, p.sku, p.barcode,
              w.name AS warehouse_name, w.code AS warehouse_code
       FROM inventory.stock s
       LEFT JOIN catalog.products p ON p.product_uuid = s.product_uuid
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = s.warehouse_uuid
       ${where}`,
      params,
    );
    return result.rows;
  }

  // ─── Stock Movements ───────────────────────────────────────────────────────

  static async listMovements(tenantUuid, { warehouseUuid, productUuid, movementType, startDate, endDate, limit = 50, offset = 0 } = {}) {
    const params = [tenantUuid];
    const conds = ['m.tenant_uuid = $1'];

    if (warehouseUuid && SecurityUtils.isValidUUID(warehouseUuid)) {
      params.push(warehouseUuid); conds.push(`m.warehouse_uuid = $${params.length}`);
    }
    if (productUuid && SecurityUtils.isValidUUID(productUuid)) {
      params.push(productUuid); conds.push(`m.product_uuid = $${params.length}`);
    }
    if (movementType) {
      params.push(String(movementType)); conds.push(`m.movement_type = $${params.length}`);
    }
    if (startDate) {
      params.push(startDate); conds.push(`m.created_at >= $${params.length}::date`);
    }
    if (endDate) {
      params.push(endDate); conds.push(`m.created_at < ($${params.length}::date + INTERVAL '1 day')`);
    }

    params.push(Math.min(Number(limit) || 50, 500));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT m.movement_uuid, m.product_uuid, m.variant_uuid, m.warehouse_uuid,
              m.movement_type, m.quantity, m.reference_type, m.reference_uuid,
              m.notes, m.created_by_uuid, m.created_at,
              p.name AS product_name, p.sku,
              w.name AS warehouse_name
       FROM inventory.stock_movements m
       LEFT JOIN catalog.products p ON p.product_uuid = m.product_uuid
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = m.warehouse_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY m.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows;
  }

  // ─── Stock Adjustments ─────────────────────────────────────────────────────

  static async listAdjustments(tenantUuid, { warehouseUuid, limit = 20, offset = 0 } = {}) {
    const params = [tenantUuid];
    const conds = ['a.tenant_uuid = $1'];

    if (warehouseUuid && SecurityUtils.isValidUUID(warehouseUuid)) {
      params.push(warehouseUuid); conds.push(`a.warehouse_uuid = $${params.length}`);
    }
    params.push(Math.min(Number(limit) || 20, 200));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT a.adjustment_uuid, a.warehouse_uuid, a.adjustment_date, a.adjustment_type,
              a.reason, a.total_items, a.approved_by_uuid, a.created_by_uuid, a.created_at,
              w.name AS warehouse_name,
              CASE WHEN a.approved_by_uuid IS NOT NULL THEN 'approved' ELSE 'pending' END AS status
       FROM inventory.stock_adjustments a
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = a.warehouse_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY a.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows;
  }

  static async getAdjustment(tenantUuid, adjustmentUuid) {
    if (!SecurityUtils.isValidUUID(adjustmentUuid)) {
      const err = new Error('অবৈধ সমন্বয় UUID'); err.statusCode = 400; throw err;
    }

    const [adjResult, itemsResult] = await Promise.all([
      SafeQuery.execute(
        `SELECT a.adjustment_uuid, a.warehouse_uuid, a.adjustment_date, a.adjustment_type,
                a.reason, a.total_items, a.approved_by_uuid, a.created_by_uuid, a.created_at,
                w.name AS warehouse_name,
                CASE WHEN a.approved_by_uuid IS NOT NULL THEN 'approved' ELSE 'pending' END AS status
         FROM inventory.stock_adjustments a
         LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = a.warehouse_uuid
         WHERE a.tenant_uuid = $1 AND a.adjustment_uuid = $2
         LIMIT 1`,
        [tenantUuid, adjustmentUuid],
      ),
      SafeQuery.execute(
        `SELECT ai.product_uuid, ai.variant_uuid, ai.current_quantity,
                ai.adjusted_quantity, ai.difference, ai.notes,
                p.name AS product_name, p.sku
         FROM inventory.stock_adjustment_items ai
         LEFT JOIN catalog.products p ON p.product_uuid = ai.product_uuid
         WHERE ai.adjustment_uuid = $1`,
        [adjustmentUuid],
      ),
    ]);

    const adj = adjResult.rows[0];
    if (!adj) return null;
    adj.items = itemsResult.rows;
    return adj;
  }

  static async createAdjustment(tenantUuid, data = {}, createdByUuid = null) {
    const { warehouseUuid, adjustmentType, reason, items = [] } = data;

    if (!warehouseUuid || !SecurityUtils.isValidUUID(warehouseUuid)) {
      const err = new Error('গুদাম UUID প্রয়োজন'); err.statusCode = 400; throw err;
    }
    if (!items.length) {
      const err = new Error('কমপক্ষে একটি পণ্য প্রয়োজন'); err.statusCode = 400; throw err;
    }

    return SafeQuery.transaction(async (client) => {
      const adjResult = await client.query(
        `INSERT INTO inventory.stock_adjustments
           (tenant_uuid, warehouse_uuid, adjustment_date, adjustment_type, reason, total_items, created_by_uuid)
         VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6, $7)
         RETURNING adjustment_uuid, warehouse_uuid, adjustment_date, adjustment_type, reason, total_items, created_at`,
        [
          tenantUuid, warehouseUuid,
          data.adjustment_date || null,
          adjustmentType ? SecurityUtils.sanitizeString(adjustmentType, { maxLength: 100 }) : 'manual',
          reason ? SecurityUtils.sanitizeString(reason, { maxLength: 500 }) : null,
          items.length,
          createdByUuid || null,
        ],
      );

      const adj = adjResult.rows[0];

      for (const item of items) {
        if (!item.product_uuid || !SecurityUtils.isValidUUID(item.product_uuid)) continue;
        const currentQty = Number(item.current_quantity) || 0;
        const adjustedQty = Number(item.adjusted_quantity);
        if (!Number.isFinite(adjustedQty)) continue;

        await client.query(
          `INSERT INTO inventory.stock_adjustment_items
             (adjustment_uuid, product_uuid, variant_uuid, current_quantity, adjusted_quantity, notes)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            adj.adjustment_uuid,
            item.product_uuid,
            item.variant_uuid && SecurityUtils.isValidUUID(item.variant_uuid) ? item.variant_uuid : null,
            currentQty,
            adjustedQty,
            item.notes ? SecurityUtils.sanitizeString(item.notes, { maxLength: 500 }) : null,
          ],
        );
      }

      return adj;
    });
  }

  static async applyAdjustment(tenantUuid, adjustmentUuid, approvedByUuid) {
    if (!SecurityUtils.isValidUUID(adjustmentUuid)) {
      const err = new Error('অবৈধ সমন্বয় UUID'); err.statusCode = 400; throw err;
    }

    return SafeQuery.transaction(async (client) => {
      const adjRes = await client.query(
        `SELECT adjustment_uuid, warehouse_uuid, approved_by_uuid
         FROM inventory.stock_adjustments
         WHERE tenant_uuid = $1 AND adjustment_uuid = $2
         FOR UPDATE`,
        [tenantUuid, adjustmentUuid],
      );
      const adj = adjRes.rows[0];
      if (!adj) { const err = new Error('সমন্বয় পাওয়া যায়নি'); err.statusCode = 404; throw err; }
      if (adj.approved_by_uuid) { const err = new Error('এই সমন্বয় ইতিমধ্যে অনুমোদিত'); err.statusCode = 409; throw err; }

      const itemsRes = await client.query(
        `SELECT product_uuid, variant_uuid, difference
         FROM inventory.stock_adjustment_items WHERE adjustment_uuid = $1`,
        [adjustmentUuid],
      );

      for (const item of itemsRes.rows) {
        const diff = Number(item.difference);
        if (diff === 0) continue;

        // IS NOT DISTINCT FROM handles nullable variant_uuid correctly
        const updated = await client.query(
          `UPDATE inventory.stock
           SET quantity = GREATEST(0, quantity + $1)
           WHERE tenant_uuid = $2 AND product_uuid = $3 AND warehouse_uuid = $4
             AND (variant_uuid IS NOT DISTINCT FROM $5)`,
          [diff, tenantUuid, item.product_uuid, adj.warehouse_uuid, item.variant_uuid],
        );

        if (updated.rowCount === 0) {
          await client.query(
            `INSERT INTO inventory.stock (tenant_uuid, product_uuid, variant_uuid, warehouse_uuid, quantity)
             VALUES ($1, $2, $3, $4, $5)`,
            [tenantUuid, item.product_uuid, item.variant_uuid, adj.warehouse_uuid, Math.max(0, diff)],
          );
        }

        await client.query(
          `INSERT INTO inventory.stock_movements
             (tenant_uuid, product_uuid, variant_uuid, warehouse_uuid, movement_type, quantity,
              reference_type, reference_uuid, created_by_uuid)
           VALUES ($1, $2, $3, $4, $5, $6, 'adjustment', $7, $8)`,
          [
            tenantUuid, item.product_uuid, item.variant_uuid, adj.warehouse_uuid,
            diff > 0 ? 'adjustment_in' : 'adjustment_out',
            Math.abs(diff),
            adjustmentUuid,
            approvedByUuid || null,
          ],
        );
      }

      const updRes = await client.query(
        `UPDATE inventory.stock_adjustments SET approved_by_uuid = $1
         WHERE adjustment_uuid = $2
         RETURNING adjustment_uuid, approved_by_uuid`,
        [approvedByUuid || null, adjustmentUuid],
      );

      return updRes.rows[0];
    });
  }
}

module.exports = InventoryModel;

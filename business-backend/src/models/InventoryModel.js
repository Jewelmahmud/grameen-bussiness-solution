const crypto = require('crypto');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const StockLedger = require('../inventory/stockLedger');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const {
  planTransfer,
  computeReorderShortfall,
  classifyDeadStock,
  computeWeightedValuation,
  round2,
} = require('../inventory/inventoryRules');
const ApprovalModel = require('./ApprovalModel');
const { needsApproval } = require('../approvals/queueRules');

/** Accept either { tenantUuid, businessUuid } scope or legacy bare tenantUuid string. */
function resolveOptScope(scopeOrTenant) {
  if (typeof scopeOrTenant === 'string') {
    return { tenantUuid: scopeOrTenant, businessUuid: null };
  }
  return assertScope(scopeOrTenant);
}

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

    // Every warehouse belongs to a business of this tenant: the one given (if it is the tenant's),
    // else the tenant's primary business.
    const wanted = data.business_uuid && SecurityUtils.isValidUUID(data.business_uuid) ? data.business_uuid : null;
    const owner = await SafeQuery.execute(
      `SELECT business_uuid FROM business.businesses
       WHERE tenant_uuid = $1 AND ($2::uuid IS NULL OR business_uuid = $2::uuid)
       ORDER BY is_primary DESC, created_at ASC LIMIT 1`,
      [tenantUuid, wanted],
    );
    const businessUuid = owner.rows[0] && owner.rows[0].business_uuid;
    if (!businessUuid) {
      const err = new Error('আগে ব্যবসা সেটআপ করুন'); err.statusCode = 400; throw err;
    }

    const result = await SafeQuery.execute(
      `INSERT INTO inventory.warehouses
         (tenant_uuid, business_uuid, name, code, warehouse_type,
          address, city, district, phone, manager_uuid, is_active, is_primary)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING warehouse_uuid, name, code, warehouse_type, address, city, district,
                 phone, manager_uuid, is_active, is_primary, created_at, updated_at`,
      [
        tenantUuid,
        businessUuid,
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

  static async getStockList(scopeOrTenant, { warehouseUuid, productUuid, showLowStock, limit = 50, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = resolveOptScope(scopeOrTenant);
    const params = [tenantUuid];
    const conds = ['s.tenant_uuid = $1'];

    if (businessUuid) {
      params.push(businessUuid); conds.push(`s.business_uuid = $${params.length}`);
    }
    if (warehouseUuid && SecurityUtils.isValidUUID(warehouseUuid)) {
      params.push(warehouseUuid); conds.push(`s.warehouse_uuid = $${params.length}`);
    }
    if (productUuid && SecurityUtils.isValidUUID(productUuid)) {
      params.push(productUuid); conds.push(`s.product_uuid = $${params.length}`);
    }
    if (showLowStock) {
      conds.push(`s.available_quantity <= COALESCE(p.alert_quantity, 0)`);
    }

    params.push(Math.min(Number(limit) || 50, 500));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT s.product_uuid, s.variant_uuid, s.warehouse_uuid,
              s.quantity, s.reserved_quantity, s.available_quantity, s.updated_at,
              p.name AS product_name, p.sku, p.barcode, p.cost_price, COALESCE(p.selling_price, 0) AS price,
              COALESCE(p.alert_quantity, 0) AS alert_quantity,
              c.name AS category_name,
              w.name AS warehouse_name, w.code AS warehouse_code
       FROM inventory.stock s
       LEFT JOIN catalog.products p ON p.product_uuid = s.product_uuid
       LEFT JOIN catalog.categories c ON c.category_uuid = p.category_uuid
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
      `SELECT a.adjustment_uuid, a.warehouse_uuid, a.adjustment_date::text AS adjustment_date, a.adjustment_type,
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
        `SELECT a.adjustment_uuid, a.warehouse_uuid, a.adjustment_date::text AS adjustment_date, a.adjustment_type,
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
    // The route validates warehouse_uuid; older callers send warehouseUuid.
    const warehouseUuid = data.warehouse_uuid || data.warehouseUuid;
    const adjustmentType = data.adjustment_type || data.adjustmentType;
    const { reason, items = [] } = data;

    if (!warehouseUuid || !SecurityUtils.isValidUUID(warehouseUuid)) {
      const err = new Error('গুদাম UUID প্রয়োজন'); err.statusCode = 400; throw err;
    }
    if (!items.length) {
      const err = new Error('কমপক্ষে একটি পণ্য প্রয়োজন'); err.statusCode = 400; throw err;
    }

    const adjDate = data.adjustment_date || todayInDhaka();

    return SafeQuery.transaction(async (client) => {
      const adjResult = await client.query(
        `INSERT INTO inventory.stock_adjustments
           (tenant_uuid, warehouse_uuid, adjustment_date, adjustment_type, reason, total_items, created_by_uuid)
         VALUES ($1, $2, $3::date, $4, $5, $6, $7)
         RETURNING adjustment_uuid, warehouse_uuid, adjustment_date::text AS adjustment_date, adjustment_type, reason, total_items, created_at`,
        [
          tenantUuid, warehouseUuid,
          adjDate,
          adjustmentType ? SecurityUtils.sanitizeString(adjustmentType, { maxLength: 100 }) : 'manual',
          reason ? SecurityUtils.sanitizeString(reason, { maxLength: 500 }) : null,
          items.length,
          createdByUuid || null,
        ],
      );

      const adj = adjResult.rows[0];

      for (const item of items) {
        if (!item.product_uuid || !SecurityUtils.isValidUUID(item.product_uuid)) continue;
        const variantUuid = item.variant_uuid && SecurityUtils.isValidUUID(item.variant_uuid) ? item.variant_uuid : null;
        let currentQty = item.current_quantity !== undefined ? Number(item.current_quantity) : NaN;
        if (!Number.isFinite(currentQty)) {
          // eslint-disable-next-line no-await-in-loop
          const curRes = await client.query(
            `SELECT COALESCE(quantity, 0) AS qty FROM inventory.stock
             WHERE tenant_uuid = $1 AND product_uuid = $2 AND warehouse_uuid = $3
               AND variant_uuid IS NOT DISTINCT FROM $4
             LIMIT 1`,
            [tenantUuid, item.product_uuid, warehouseUuid, variantUuid],
          );
          currentQty = Number(curRes.rows[0]?.qty || 0);
        }
        const rawAdjusted = item.adjusted_quantity !== undefined ? item.adjusted_quantity : item.counted_quantity;
        const adjustedQty = Number(rawAdjusted);
        if (!Number.isFinite(adjustedQty)) continue;

        // eslint-disable-next-line no-await-in-loop
        await client.query(
          `INSERT INTO inventory.stock_adjustment_items
             (adjustment_uuid, product_uuid, variant_uuid, current_quantity, adjusted_quantity, notes)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            adj.adjustment_uuid,
            item.product_uuid,
            variantUuid,
            currentQty,
            adjustedQty,
            item.notes ? SecurityUtils.sanitizeString(item.notes, { maxLength: 500 }) : null,
          ],
        );
      }

      return adj;
    });
  }

  /**
   * Apply a stock adjustment. For a staff member (`actor`) at or above the business's threshold it
   * is queued for approval instead (`queued: true`) and stock does not move. The owner applies
   * directly, which also approves an open request.
   */
  static async applyAdjustment(tenantUuid, adjustmentUuid, approvedByUuid, { actor = null } = {}) {
    if (!SecurityUtils.isValidUUID(adjustmentUuid)) {
      const err = new Error('অবৈধ সমন্বয় UUID'); err.statusCode = 400; throw err;
    }

    return SafeQuery.transaction(async (client) => {
      const adj = await this._lockAdjustment(client, tenantUuid, adjustmentUuid);
      if (actor?.businessUuid && actor.businessUuid !== adj.business_uuid) {
        const err = new Error('এই ব্যবসায় আপনার প্রবেশাধিকার নেই'); err.statusCode = 403; throw err;
      }
      const scope = { tenantUuid, businessUuid: adj.business_uuid };
      const open = await ApprovalModel.pendingIn(client, scope, 'stock_adjustment', adjustmentUuid);
      if (actor) {
        if (open) return { adjustment_uuid: adjustmentUuid, queued: true, approval: open };
        const approval = await this._queueIfNeeded(client, scope, adjustmentUuid, actor, approvedByUuid);
        if (approval) return { adjustment_uuid: adjustmentUuid, queued: true, approval };
      }
      const applied = await this._applyAdjustment(client, tenantUuid, adj, approvedByUuid);
      if (open) await ApprovalModel.closeIn(client, scope, open.approval_uuid, 'approved', approvedByUuid || null);
      return applied;
    });
  }

  /** Apply an adjustment inside the caller's transaction (an approval being granted). */
  static async applyAdjustmentIn(client, tenantUuid, adjustmentUuid, approvedByUuid) {
    const adj = await this._lockAdjustment(client, tenantUuid, adjustmentUuid);
    return this._applyAdjustment(client, tenantUuid, adj, approvedByUuid);
  }

  /** File an approval request when the value of the change reaches the rule; else null. */
  static async _queueIfNeeded(client, scope, adjustmentUuid, actor, userId) {
    const rule = await ApprovalModel.ruleIn(client, scope, 'stock_adjustment');
    if (!rule?.enabled) return null;
    // Value of the change: every counted difference, up or down, at cost price.
    const valued = await client.query(
      `SELECT COALESCE(SUM(ABS(i.difference) * COALESCE(v.cost_price, p.cost_price, 0)), 0) AS value
       FROM inventory.stock_adjustment_items i
       LEFT JOIN catalog.products p ON p.product_uuid = i.product_uuid AND p.tenant_uuid = $2
       LEFT JOIN catalog.product_variants v ON v.variant_uuid = i.variant_uuid AND v.product_uuid = p.product_uuid
       WHERE i.adjustment_uuid = $1`,
      [adjustmentUuid, scope.tenantUuid],
    );
    const value = Math.round(Number(valued.rows[0]?.value || 0) * 100) / 100;
    if (!needsApproval(rule, actor, value)) return null;
    const described = await client.query(
      `SELECT concat_ws(' — ', w.name, a.reason) AS summary
       FROM inventory.stock_adjustments a
       JOIN inventory.warehouses w ON w.warehouse_uuid = a.warehouse_uuid AND w.tenant_uuid = a.tenant_uuid
       WHERE a.adjustment_uuid = $1`,
      [adjustmentUuid],
    );
    return ApprovalModel.fileIn(client, scope, {
      kind: 'stock_adjustment', subjectUuid: adjustmentUuid, amount: value,
      summary: described.rows[0]?.summary || null, userId: userId || null,
    });
  }

  static async _lockAdjustment(client, tenantUuid, adjustmentUuid) {
    const adjRes = await client.query(
      `SELECT a.adjustment_uuid, a.warehouse_uuid, a.approved_by_uuid, w.business_uuid
       FROM inventory.stock_adjustments a
       JOIN inventory.warehouses w ON w.warehouse_uuid = a.warehouse_uuid AND w.tenant_uuid = a.tenant_uuid
       WHERE a.tenant_uuid = $1 AND a.adjustment_uuid = $2
       FOR UPDATE OF a`,
      [tenantUuid, adjustmentUuid],
    );
    const adj = adjRes.rows[0];
    if (!adj) { const err = new Error('সমন্বয় পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    if (adj.approved_by_uuid) { const err = new Error('এই সমন্বয় ইতিমধ্যে অনুমোদিত'); err.statusCode = 409; throw err; }
    return adj;
  }

  static async _applyAdjustment(client, tenantUuid, adj, approvedByUuid) {
    const adjustmentUuid = adj.adjustment_uuid;
    const itemsRes = await client.query(
      `SELECT product_uuid, variant_uuid, difference
       FROM inventory.stock_adjustment_items WHERE adjustment_uuid = $1`,
      [adjustmentUuid],
    );

    for (const item of itemsRes.rows) {
      const diff = Number(item.difference);
      if (diff === 0) continue;

      // The stock ledger is the only way stock changes (row + signed movement + balance_after).
      // eslint-disable-next-line no-await-in-loop
      await StockLedger.applyDelta(client, {
        tenantUuid,
        businessUuid: adj.business_uuid,
        productUuid: item.product_uuid,
        warehouseUuid: adj.warehouse_uuid,
        variantUuid: item.variant_uuid || null,
        delta: diff,
        type: 'adjustment',
        referenceType: 'adjustment',
        referenceUuid: adjustmentUuid,
        userId: approvedByUuid || null,
      });
    }

    const updRes = await client.query(
      `UPDATE inventory.stock_adjustments SET approved_by_uuid = $1
       WHERE adjustment_uuid = $2
       RETURNING adjustment_uuid, approved_by_uuid`,
      [approvedByUuid || null, adjustmentUuid],
    );

    return updRes.rows[0];
  }

  // ─── Inter-Warehouse Stock Transfers ───────────────────────────────────────

  static async createTransfer(scope, data = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planTransfer(data);

    return SafeQuery.transaction(async (client) => {
      const whRes = await client.query(
        `SELECT warehouse_uuid, name, is_active
         FROM inventory.warehouses
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND warehouse_uuid = ANY($3::uuid[])`,
        [tenantUuid, businessUuid, [plan.from_warehouse_uuid, plan.to_warehouse_uuid]],
      );
      const whMap = new Map(whRes.rows.map((w) => [w.warehouse_uuid, w]));
      const fromWh = whMap.get(plan.from_warehouse_uuid);
      const toWh = whMap.get(plan.to_warehouse_uuid);

      if (!fromWh || !toWh) {
        const err = new Error('উৎস বা গন্তব্য গুদাম পাওয়া যায়নি'); err.statusCode = 404; throw err;
      }
      if (!fromWh.is_active || !toWh.is_active) {
        const err = new Error('নিষ্ক্রিয় গুদামে ট্রান্সফার করা যাবে না'); err.statusCode = 400; throw err;
      }

      const productIds = plan.items.map((i) => i.product_uuid);
      const prodRes = await client.query(
        `SELECT product_uuid, name, sku
         FROM catalog.products
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND product_uuid = ANY($3::uuid[])`,
        [tenantUuid, businessUuid, productIds],
      );
      const prodMap = new Map(prodRes.rows.map((p) => [p.product_uuid, p]));
      if (plan.items.some((i) => !prodMap.has(i.product_uuid))) {
        const err = new Error('এক বা একাধিক পণ্য এই ব্যবসায় পাওয়া যায়নি'); err.statusCode = 404; throw err;
      }

      const month = todayInDhaka().slice(0, 7).replace('-', '');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`inventory.transfer:${tenantUuid}:${businessUuid}`]);
      const seqRes = await client.query(
        `SELECT COUNT(DISTINCT reference_uuid) AS cnt
         FROM inventory.stock_movements
         WHERE tenant_uuid = $1 AND reference_type = 'transfer' AND reference_uuid IS NOT NULL`,
        [tenantUuid],
      );
      const transferNumber = `TRF-${month}-${String(Number(seqRes.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;
      const transferUuid = crypto.randomUUID();
      const noteText = plan.notes ? `${transferNumber} - ${plan.notes}` : transferNumber;

      const movedItems = [];
      let totalQty = 0;

      for (const item of plan.items) {
        // eslint-disable-next-line no-await-in-loop
        const curRes = await client.query(
          `SELECT COALESCE(available_quantity, quantity, 0) AS qty
           FROM inventory.stock
           WHERE tenant_uuid = $1 AND product_uuid = $2 AND warehouse_uuid = $3
             AND variant_uuid IS NOT DISTINCT FROM $4
           FOR UPDATE`,
          [tenantUuid, item.product_uuid, plan.from_warehouse_uuid, item.variant_uuid],
        );
        const avail = Number(curRes.rows[0]?.qty || 0);
        if (avail < item.quantity) {
          const pname = prodMap.get(item.product_uuid)?.name || 'পণ্য';
          const err = new Error(`${pname}-এর পর্যাপ্ত স্টক উৎস গুদামে নেই (আছে: ${avail}, প্রয়োজন: ${item.quantity})`);
          err.statusCode = 400;
          throw err;
        }

        // eslint-disable-next-line no-await-in-loop
        await StockLedger.applyDelta(client, {
          tenantUuid,
          businessUuid,
          productUuid: item.product_uuid,
          variantUuid: item.variant_uuid,
          warehouseUuid: plan.from_warehouse_uuid,
          delta: -item.quantity,
          type: 'transfer_out',
          referenceType: 'transfer',
          referenceUuid: transferUuid,
          notes: noteText,
          userId: userId || null,
        });

        // eslint-disable-next-line no-await-in-loop
        await StockLedger.applyDelta(client, {
          tenantUuid,
          businessUuid,
          productUuid: item.product_uuid,
          variantUuid: item.variant_uuid,
          warehouseUuid: plan.to_warehouse_uuid,
          delta: item.quantity,
          type: 'transfer_in',
          referenceType: 'transfer',
          referenceUuid: transferUuid,
          notes: noteText,
          userId: userId || null,
        });

        totalQty = round2(totalQty + item.quantity);
        movedItems.push({
          ...item,
          product_name: prodMap.get(item.product_uuid)?.name || '',
          sku: prodMap.get(item.product_uuid)?.sku || '',
        });
      }

      return {
        transfer_uuid: transferUuid,
        transfer_number: transferNumber,
        from_warehouse: { warehouse_uuid: fromWh.warehouse_uuid, name: fromWh.name },
        to_warehouse: { warehouse_uuid: toWh.warehouse_uuid, name: toWh.name },
        items: movedItems,
        item_count: movedItems.length,
        total_quantity: totalQty,
        notes: plan.notes,
        transfer_date: todayInDhaka(),
      };
    });
  }

  static async listTransfers(scope, { warehouseUuid, limit = 50, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = [
      'm.tenant_uuid = $1',
      "m.reference_type = 'transfer'",
      'm.reference_uuid IS NOT NULL',
      'w.business_uuid = $2',
    ];
    if (warehouseUuid && SecurityUtils.isValidUUID(warehouseUuid)) {
      params.push(warehouseUuid);
      conds.push(`m.warehouse_uuid = $${params.length}`);
    }
    params.push(Math.min(Number(limit) || 50, 200));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT m.reference_uuid AS transfer_uuid,
              MAX(SPLIT_PART(COALESCE(m.notes, ''), ' - ', 1)) AS transfer_number,
              MAX(CASE WHEN m.movement_type = 'transfer_out' THEN m.warehouse_uuid::text END) AS from_warehouse_uuid,
              MAX(CASE WHEN m.movement_type = 'transfer_out' THEN w.name END) AS from_warehouse_name,
              MAX(CASE WHEN m.movement_type = 'transfer_in' THEN m.warehouse_uuid::text END) AS to_warehouse_uuid,
              MAX(CASE WHEN m.movement_type = 'transfer_in' THEN w.name END) AS to_warehouse_name,
              COUNT(DISTINCT m.product_uuid)::int AS item_count,
              COALESCE(SUM(CASE WHEN m.movement_type = 'transfer_in' THEN m.quantity ELSE 0 END), 0) AS total_quantity,
              MAX(m.notes) AS notes,
              MIN(m.created_at)::date::text AS transfer_date,
              MAX(m.created_at) AS created_at
       FROM inventory.stock_movements m
       JOIN inventory.warehouses w ON w.warehouse_uuid = m.warehouse_uuid
       WHERE ${conds.join(' AND ')}
       GROUP BY m.reference_uuid
       ORDER BY MAX(m.created_at) DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows.map((r) => ({ ...r, total_quantity: round2(r.total_quantity) }));
  }

  // ─── Inventory Alerts, Dead Stock & Valuation ──────────────────────────────

  static async listLowStockAlerts(scope, { warehouseUuid } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = [
      's.tenant_uuid = $1',
      's.business_uuid = $2',
      'p.is_active = true',
      's.available_quantity <= COALESCE(p.alert_quantity, 0)',
      '(COALESCE(p.alert_quantity, 0) > 0 OR s.available_quantity <= 0)',
    ];
    if (warehouseUuid && SecurityUtils.isValidUUID(warehouseUuid)) {
      params.push(warehouseUuid);
      conds.push(`s.warehouse_uuid = $${params.length}`);
    }
    const result = await SafeQuery.execute(
      `SELECT s.product_uuid, s.warehouse_uuid, s.available_quantity, s.quantity,
              p.name AS product_name, p.sku, COALESCE(p.cost_price, 0) AS cost_price,
              COALESCE(p.alert_quantity, 0) AS alert_quantity,
              w.name AS warehouse_name
       FROM inventory.stock s
       JOIN catalog.products p ON p.product_uuid = s.product_uuid
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = s.warehouse_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY (COALESCE(p.alert_quantity, 0) - s.available_quantity) DESC, p.name`,
      params,
    );
    return result.rows.map(computeReorderShortfall);
  }

  static async getDeadStockReport(scope, { days = 60, warehouseUuid } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['s.tenant_uuid = $1', 's.business_uuid = $2', 'p.is_active = true', 's.quantity > 0'];
    if (warehouseUuid && SecurityUtils.isValidUUID(warehouseUuid)) {
      params.push(warehouseUuid);
      conds.push(`s.warehouse_uuid = $${params.length}`);
    }
    const result = await SafeQuery.execute(
      `SELECT s.product_uuid, s.warehouse_uuid, s.quantity,
              p.name AS product_name, p.sku, COALESCE(p.cost_price, 0) AS cost_price,
              w.name AS warehouse_name,
              lm.last_sold_at
       FROM inventory.stock s
       JOIN catalog.products p ON p.product_uuid = s.product_uuid
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = s.warehouse_uuid
       LEFT JOIN (
         SELECT product_uuid, warehouse_uuid,
                MAX(created_at) FILTER (WHERE movement_type = 'sale')::date::text AS last_sold_at
         FROM inventory.stock_movements
         WHERE tenant_uuid = $1
         GROUP BY product_uuid, warehouse_uuid
       ) lm ON lm.product_uuid = s.product_uuid AND lm.warehouse_uuid = s.warehouse_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY p.name`,
      params,
    );
    return classifyDeadStock(result.rows, { days, today: todayInDhaka() });
  }

  static async getWeightedValuation(scope, { warehouseUuid } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['s.tenant_uuid = $1', 's.business_uuid = $2', 'p.is_active = true', 's.quantity > 0'];
    if (warehouseUuid && SecurityUtils.isValidUUID(warehouseUuid)) {
      params.push(warehouseUuid);
      conds.push(`s.warehouse_uuid = $${params.length}`);
    }
    const result = await SafeQuery.execute(
      `SELECT s.warehouse_uuid, w.name AS warehouse_name,
              s.product_uuid, p.name AS product_name, p.sku,
              s.quantity, COALESCE(p.cost_price, 0) AS cost_price, COALESCE(p.selling_price, 0) AS price
       FROM inventory.stock s
       JOIN catalog.products p ON p.product_uuid = s.product_uuid
       LEFT JOIN inventory.warehouses w ON w.warehouse_uuid = s.warehouse_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY w.name, p.name`,
      params,
    );
    return computeWeightedValuation(result.rows);
  }
}

module.exports = InventoryModel;

const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const StockLedger = require('../inventory/stockLedger');
const { todayInDhaka } = require('../warranty/warrantyRules');
const {
  planTable,
  planKot,
  validateKotTransition,
  computeRecipeCost,
  planWastage,
} = require('../restaurant/restaurantRules');

function httpErr(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class RestaurantModel {
  static async _defaultWarehouse(client, scope, requested = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (requested && SecurityUtils.isValidUUID(requested)) {
      const w = await client.query(
        `SELECT warehouse_uuid FROM inventory.warehouses WHERE tenant_uuid = $1 AND business_uuid = $2 AND warehouse_uuid = $3 LIMIT 1`,
        [tenantUuid, businessUuid, requested],
      );
      if (w.rows[0]) return w.rows[0].warehouse_uuid;
    }
    const w = await client.query(
      `SELECT warehouse_uuid FROM inventory.warehouses
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true
       ORDER BY is_primary DESC NULLS LAST, created_at ASC LIMIT 1`,
      [tenantUuid, businessUuid],
    );
    return w.rows[0]?.warehouse_uuid || null;
  }

  // ─── Tables ─────────────────────────────────────────────────────────────────

  static async listTables(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT table_uuid, table_number, name, capacity, area, status, is_active, created_at
       FROM restaurant.tables
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true
       ORDER BY area, table_number`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async createTable(scope, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planTable(data);
    try {
      const res = await SafeQuery.execute(
        `INSERT INTO restaurant.tables (tenant_uuid, business_uuid, table_number, name, capacity, area, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING table_uuid, table_number, name, capacity, area, status, is_active, created_at`,
        [tenantUuid, businessUuid, plan.tableNumber, plan.name, plan.capacity, plan.area, plan.status],
      );
      return res.rows[0];
    } catch (err) {
      if (err && err.code === '23505') throw httpErr('এই টেবিল নম্বরটি আগেই যোগ করা আছে', 409);
      throw err;
    }
  }

  static async updateTable(scope, tableUuid, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tableUuid)) throw httpErr('অবৈধ টেবিল UUID', 400);
    const fields = [];
    const params = [];
    if (data.status) { params.push(String(data.status).trim().toLowerCase()); fields.push(`status = $${params.length}`); }
    if (data.name !== undefined) { params.push(data.name ? String(data.name).trim().slice(0, 100) : null); fields.push(`name = $${params.length}`); }
    if (data.capacity !== undefined) { params.push(Number(data.capacity)); fields.push(`capacity = $${params.length}`); }
    if (!fields.length) throw httpErr('আপডেট করার মতো কোনো তথ্য নেই', 400);

    params.push(tenantUuid, businessUuid, tableUuid);
    const res = await SafeQuery.execute(
      `UPDATE restaurant.tables
       SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $${params.length - 2} AND business_uuid = $${params.length - 1} AND table_uuid = $${params.length}
       RETURNING table_uuid, table_number, name, capacity, area, status, is_active`,
      params,
    );
    if (!res.rows[0]) throw httpErr('টেবিল পাওয়া যায়নি', 404);
    return res.rows[0];
  }

  // ─── Kitchen Order Tickets (KOT) ────────────────────────────────────────────

  static async listKots(scope, { status } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['k.tenant_uuid = $1', 'k.business_uuid = $2'];
    if (status) { params.push(status); conds.push(`k.status = $${params.length}`); }

    const res = await SafeQuery.execute(
      `SELECT k.kot_uuid, k.kot_number, k.table_uuid, t.table_number, k.order_type,
              k.guest_count, k.status, k.items, k.total_amount, k.stock_deducted,
              k.notes, k.created_at, k.updated_at
       FROM restaurant.kitchen_tickets k
       LEFT JOIN restaurant.tables t ON t.table_uuid = k.table_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY k.created_at DESC
       LIMIT 100`,
      params,
    );
    return res.rows;
  }

  static async createKot(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planKot(data);

    return SafeQuery.transaction(async (client) => {
      let tableUuid = null;
      if (plan.tableUuid && SecurityUtils.isValidUUID(plan.tableUuid)) {
        const t = await client.query(
          `SELECT table_uuid FROM restaurant.tables WHERE tenant_uuid = $1 AND business_uuid = $2 AND table_uuid = $3 LIMIT 1`,
          [tenantUuid, businessUuid, plan.tableUuid],
        );
        if (!t.rows[0]) throw httpErr('টেবিল পাওয়া যায়নি', 404);
        tableUuid = t.rows[0].table_uuid;
        await client.query(`UPDATE restaurant.tables SET status = 'occupied', updated_at = CURRENT_TIMESTAMP WHERE table_uuid = $1`, [tableUuid]);
      }

      const month = todayInDhaka().slice(0, 7).replace('-', '');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`restaurant.kot:${tenantUuid}:${businessUuid}`]);
      const cnt = await client.query(
        `SELECT COUNT(*) AS cnt FROM restaurant.kitchen_tickets WHERE tenant_uuid = $1 AND business_uuid = $2`,
        [tenantUuid, businessUuid],
      );
      const kotNumber = `KOT-${month}-${String(Number(cnt.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;

      const res = await client.query(
        `INSERT INTO restaurant.kitchen_tickets
           (tenant_uuid, business_uuid, kot_number, table_uuid, order_type, guest_count, status, items, total_amount, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6,'pending',$7::jsonb,$8,$9,$10)
         RETURNING kot_uuid, kot_number, table_uuid, order_type, guest_count, status, items, total_amount, stock_deducted, notes, created_at`,
        [tenantUuid, businessUuid, kotNumber, tableUuid, plan.orderType, plan.guestCount, JSON.stringify(plan.items), plan.totalAmount, plan.notes, userUuid || null],
      );
      return res.rows[0];
    });
  }

  static async updateKotStatus(scope, kotUuid, { status } = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(kotUuid)) throw httpErr('অবৈধ KOT UUID', 400);

    return SafeQuery.transaction(async (client) => {
      const kRes = await client.query(
        `SELECT kot_uuid, kot_number, table_uuid, status, items, stock_deducted
         FROM restaurant.kitchen_tickets
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND kot_uuid = $3 FOR UPDATE`,
        [tenantUuid, businessUuid, kotUuid],
      );
      const kot = kRes.rows[0];
      if (!kot) throw httpErr('KOT পাওয়া যায়নি', 404);
      validateKotTransition(kot.status, status);

      let stockDeducted = Boolean(kot.stock_deducted);
      // Recipe-based stock deduction when served
      if (status === 'served' && !stockDeducted) {
        const warehouseUuid = await this._defaultWarehouse(client, scope);
        if (warehouseUuid && Array.isArray(kot.items)) {
          const prodUuids = kot.items.map((i) => i.product_uuid).filter((id) => SecurityUtils.isValidUUID(id));
          if (prodUuids.length > 0) {
            const recRes = await client.query(
              `SELECT menu_product_uuid, yield_qty, ingredients
               FROM restaurant.recipes
               WHERE tenant_uuid = $1 AND business_uuid = $2 AND menu_product_uuid = ANY($3::uuid[])`,
              [tenantUuid, businessUuid, prodUuids],
            );
            const recMap = new Map(recRes.rows.map((r) => [String(r.menu_product_uuid), r]));
            for (const item of kot.items) {
              const rec = recMap.get(String(item.product_uuid));
              if (!rec || !Array.isArray(rec.ingredients)) continue;
              const scale = Number(item.quantity || 1) / Math.max(Number(rec.yield_qty || 1), 0.001);
              for (const ing of rec.ingredients) {
                if (!SecurityUtils.isValidUUID(ing.ingredient_product_uuid)) continue;
                const deductQty = Math.round(Number(ing.quantity || 0) * scale * 1000) / 1000;
                if (deductQty <= 0) continue;
                await StockLedger.applyDelta(client, {
                  tenantUuid,
                  businessUuid,
                  warehouseUuid,
                  productUuid: ing.ingredient_product_uuid,
                  delta: -deductQty,
                  type: 'sale',
                  referenceType: 'kot',
                  referenceUuid: kot.kot_uuid,
                  referenceNumber: kot.kot_number,
                  userUuid,
                  notes: `রেসিপি স্টক কর্তন (${kot.kot_number})`,
                });
              }
            }
          }
        }
        stockDeducted = true;
      }

      if ((status === 'served' || status === 'cancelled') && kot.table_uuid) {
        await client.query(`UPDATE restaurant.tables SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE table_uuid = $1`, [kot.table_uuid]);
      }

      const upd = await client.query(
        `UPDATE restaurant.kitchen_tickets
         SET status = $1, stock_deducted = $2, updated_at = CURRENT_TIMESTAMP
         WHERE kot_uuid = $3
         RETURNING kot_uuid, kot_number, table_uuid, status, stock_deducted, total_amount, updated_at`,
        [status, stockDeducted, kotUuid],
      );
      return upd.rows[0];
    });
  }

  // ─── Recipes & Food Cost ────────────────────────────────────────────────────

  static async listRecipes(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT r.recipe_uuid, r.menu_product_uuid, p.name AS menu_product_name,
              r.yield_qty, r.ingredients, r.total_food_cost, r.selling_price, r.food_cost_pct, r.notes, r.updated_at
       FROM restaurant.recipes r
       JOIN catalog.products p ON p.product_uuid = r.menu_product_uuid
       WHERE r.tenant_uuid = $1 AND r.business_uuid = $2
       ORDER BY p.name`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async upsertRecipe(scope, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const menuProductUuid = data.menu_product_uuid || data.menuProductUuid;
    if (!SecurityUtils.isValidUUID(menuProductUuid)) throw httpErr('মেনু পণ্য UUID প্রয়োজন', 400);

    const pRes = await SafeQuery.execute(
      `SELECT product_uuid, selling_price FROM catalog.products WHERE tenant_uuid = $1 AND business_uuid = $2 AND product_uuid = $3 LIMIT 1`,
      [tenantUuid, businessUuid, menuProductUuid],
    );
    if (!pRes.rows[0]) throw httpErr('মেনু পণ্য পাওয়া যায়নি', 404);

    const calc = computeRecipeCost({
      yieldQty: data.yield_qty ?? 1,
      sellingPrice: data.selling_price ?? pRes.rows[0].selling_price ?? 0,
      ingredients: data.ingredients || [],
    });

    const res = await SafeQuery.execute(
      `INSERT INTO restaurant.recipes
         (tenant_uuid, business_uuid, menu_product_uuid, yield_qty, ingredients, total_food_cost, selling_price, food_cost_pct, notes)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9)
       ON CONFLICT (tenant_uuid, business_uuid, menu_product_uuid)
       DO UPDATE SET yield_qty = EXCLUDED.yield_qty, ingredients = EXCLUDED.ingredients,
                     total_food_cost = EXCLUDED.total_food_cost, selling_price = EXCLUDED.selling_price,
                     food_cost_pct = EXCLUDED.food_cost_pct, notes = EXCLUDED.notes, updated_at = CURRENT_TIMESTAMP
       RETURNING recipe_uuid, menu_product_uuid, yield_qty, ingredients, total_food_cost, selling_price, food_cost_pct, notes`,
      [
        tenantUuid, businessUuid, menuProductUuid, calc.yieldQty, JSON.stringify(calc.ingredients),
        calc.totalFoodCost, calc.sellingPrice, calc.foodCostPct,
        data.notes ? String(data.notes).trim().slice(0, 500) : null,
      ],
    );
    return res.rows[0];
  }

  // ─── Wastage ────────────────────────────────────────────────────────────────

  static async listWastage(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT w.wastage_uuid, w.product_uuid, p.name AS product_name,
              w.warehouse_uuid, w.quantity, w.unit_cost, w.total_cost,
              w.reason, w.wastage_date::text AS wastage_date, w.created_at
       FROM restaurant.wastage_logs w
       JOIN catalog.products p ON p.product_uuid = w.product_uuid
       WHERE w.tenant_uuid = $1 AND w.business_uuid = $2
       ORDER BY w.wastage_date DESC, w.created_at DESC
       LIMIT 100`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async logWastage(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planWastage(data, { today: todayInDhaka() });
    if (!SecurityUtils.isValidUUID(plan.productUuid)) throw httpErr('অবৈধ পণ্য UUID', 400);

    return SafeQuery.transaction(async (client) => {
      const pRes = await client.query(
        `SELECT product_uuid, cost_price FROM catalog.products WHERE tenant_uuid = $1 AND business_uuid = $2 AND product_uuid = $3 LIMIT 1`,
        [tenantUuid, businessUuid, plan.productUuid],
      );
      if (!pRes.rows[0]) throw httpErr('পণ্য পাওয়া যায়নি', 404);
      const unitCost = plan.unitCost > 0 ? plan.unitCost : Number(pRes.rows[0].cost_price || 0);
      const totalCost = Math.round(plan.quantity * unitCost * 100) / 100;
      const warehouseUuid = await this._defaultWarehouse(client, scope, plan.warehouseUuid);

      const res = await client.query(
        `INSERT INTO restaurant.wastage_logs
           (tenant_uuid, business_uuid, product_uuid, warehouse_uuid, quantity, unit_cost, total_cost, reason, wastage_date, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10)
         RETURNING wastage_uuid, product_uuid, warehouse_uuid, quantity, unit_cost, total_cost, reason, wastage_date::text AS wastage_date`,
        [tenantUuid, businessUuid, plan.productUuid, warehouseUuid, plan.quantity, unitCost, totalCost, plan.reason, plan.wastageDate, userUuid || null],
      );

      if (warehouseUuid) {
        await StockLedger.applyDelta(client, {
          tenantUuid,
          businessUuid,
          warehouseUuid,
          productUuid: plan.productUuid,
          delta: -plan.quantity,
          type: 'adjustment',
          referenceType: 'wastage',
          referenceUuid: res.rows[0].wastage_uuid,
          userUuid,
          notes: `কিচেন অপচয়: ${plan.reason}`,
        });
      }
      return res.rows[0];
    });
  }
}

module.exports = RestaurantModel;

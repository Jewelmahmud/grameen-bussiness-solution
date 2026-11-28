const SecurityUtils = require('../utils/security');
const { isRealDate } = require('../finance/expenseRules');

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });

/** Validate and normalize an inter-warehouse stock transfer payload. */
function planTransfer(data = {}) {
  const fromWarehouse = data.from_warehouse_uuid;
  const toWarehouse = data.to_warehouse_uuid;
  if (!SecurityUtils.isValidUUID(fromWarehouse) || !SecurityUtils.isValidUUID(toWarehouse)) {
    throw bad('উৎস ও গন্তব্য গুদাম UUID প্রয়োজন');
  }
  if (fromWarehouse === toWarehouse) {
    throw bad('উৎস ও গন্তব্য গুদাম একই হতে পারবে না');
  }

  const rawItems = Array.isArray(data.items) ? data.items : [];
  if (!rawItems.length) {
    throw bad('কমপক্ষে একটি পণ্য যোগ করুন');
  }

  const merged = new Map();
  for (const item of rawItems) {
    const productUuid = item && item.product_uuid;
    const variantUuid = item && item.variant_uuid && SecurityUtils.isValidUUID(item.variant_uuid)
      ? item.variant_uuid : null;
    if (!SecurityUtils.isValidUUID(productUuid)) {
      throw bad('অবৈধ পণ্য UUID');
    }
    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw bad('ট্রান্সফার পরিমাণ শূন্যের চেয়ে বেশি হতে হবে');
    }
    const key = `${productUuid}:${variantUuid || ''}`;
    const prev = merged.get(key);
    if (prev) {
      prev.quantity = round2(prev.quantity + qty);
    } else {
      merged.set(key, { product_uuid: productUuid, variant_uuid: variantUuid, quantity: round2(qty) });
    }
  }

  return {
    from_warehouse_uuid: fromWarehouse,
    to_warehouse_uuid: toWarehouse,
    items: Array.from(merged.values()),
    notes: data.notes ? SecurityUtils.sanitizeString(data.notes, { maxLength: 500 }) : null,
  };
}

/**
 * Normalize counted physical stock lines against server current stock balances.
 * Server always computes `difference = adjusted_quantity - current_quantity`.
 */
function planStockCount(items = [], stockByKey = new Map()) {
  if (!Array.isArray(items) || !items.length) {
    throw bad('কমপক্ষে একটি পণ্য গণনা যোগ করুন');
  }
  const planned = [];
  for (const item of items) {
    const productUuid = item && item.product_uuid;
    if (!SecurityUtils.isValidUUID(productUuid)) {
      throw bad('অবৈধ পণ্য UUID');
    }
    const variantUuid = item.variant_uuid && SecurityUtils.isValidUUID(item.variant_uuid) ? item.variant_uuid : null;
    const rawCounted = item.counted_quantity !== undefined ? item.counted_quantity : item.adjusted_quantity;
    const counted = Number(rawCounted);
    if (!Number.isFinite(counted) || counted < 0) {
      throw bad('গণনাকৃত পরিমাণ শূন্য বা তার বেশি হতে হবে');
    }
    const key = `${productUuid}:${variantUuid || ''}`;
    const serverQty = stockByKey instanceof Map ? stockByKey.get(key) : stockByKey[key];
    const current = item.current_quantity !== undefined && serverQty === undefined
      ? Number(item.current_quantity) || 0
      : Number(serverQty || 0);
    const adjusted = round2(counted);
    const difference = round2(adjusted - current);
    planned.push({
      product_uuid: productUuid,
      variant_uuid: variantUuid,
      current_quantity: round2(current),
      adjusted_quantity: adjusted,
      difference,
      notes: item.notes ? SecurityUtils.sanitizeString(item.notes, { maxLength: 500 }) : null,
    });
  }
  return planned;
}

/** Enrich a low-stock row with shortfall quantity and severity tag. */
function computeReorderShortfall(row = {}) {
  const avail = round2(row.available_quantity ?? row.quantity ?? 0);
  const alert = round2(row.alert_quantity ?? row.reorder_point ?? 0);
  const shortfall = Math.max(0, round2(alert - avail));
  const severity = avail <= 0 ? 'out_of_stock' : 'low_stock';
  return {
    ...row,
    available_quantity: avail,
    alert_quantity: alert,
    shortfall,
    estimated_restock_cost: round2(shortfall * Number(row.cost_price || 0)),
    severity,
  };
}

function diffDays(earlier, later) {
  if (!isRealDate(earlier) || !isRealDate(later)) return null;
  const ms = new Date(`${later}T00:00:00Z`).getTime() - new Date(`${earlier}T00:00:00Z`).getTime();
  return Math.max(0, Math.round(ms / 86400000));
}

/**
 * Filter/classify items with stock on hand that have had no outbound movement
 * within `days` days before `today`.
 */
function classifyDeadStock(rows = [], { days = 60, today } = {}) {
  const threshold = Math.max(1, Math.min(365, Number(days) || 60));
  const out = [];
  for (const row of rows || []) {
    const qty = round2(row.quantity ?? row.available_quantity ?? 0);
    if (qty <= 0) continue;
    const lastSale = row.last_sold_at ? String(row.last_sold_at).slice(0, 10) : null;
    const idleDays = lastSale && today ? diffDays(lastSale, today) : null;
    if (lastSale !== null && idleDays !== null && idleDays < threshold) continue;
    const unitCost = round2(row.cost_price || 0);
    out.push({
      ...row,
      quantity: qty,
      cost_price: unitCost,
      last_sold_at: lastSale,
      days_idle: idleDays,
      stuck_value: round2(qty * unitCost),
    });
  }
  return out.sort((a, b) => b.stuck_value - a.stuck_value);
}

/** Compute per-warehouse and overall stock valuation from cost & retail prices. */
function computeWeightedValuation(rows = []) {
  const whMap = new Map();
  const items = [];
  let totalUnits = 0;
  let totalCostValue = 0;
  let totalRetailValue = 0;

  for (const r of rows || []) {
    const qty = round2(r.quantity ?? 0);
    if (qty <= 0) continue;
    const unitCost = round2(r.cost_price ?? 0);
    const retailPrice = round2(r.price ?? r.retail_price ?? 0);
    const costValue = round2(qty * unitCost);
    const retailValue = round2(qty * retailPrice);
    totalUnits = round2(totalUnits + qty);
    totalCostValue = round2(totalCostValue + costValue);
    totalRetailValue = round2(totalRetailValue + retailValue);

    items.push({
      ...r,
      quantity: qty,
      unit_cost: unitCost,
      unit_price: retailPrice,
      cost_value: costValue,
      retail_value: retailValue,
      potential_margin: round2(retailValue - costValue),
    });

    const wKey = r.warehouse_uuid || 'default';
    const w = whMap.get(wKey) || {
      warehouse_uuid: r.warehouse_uuid || null,
      warehouse_name: r.warehouse_name || 'প্রধান গুদাম',
      sku_count: 0,
      total_units: 0,
      cost_value: 0,
      retail_value: 0,
    };
    w.sku_count += 1;
    w.total_units = round2(w.total_units + qty);
    w.cost_value = round2(w.cost_value + costValue);
    w.retail_value = round2(w.retail_value + retailValue);
    whMap.set(wKey, w);
  }

  return {
    total_skus: items.length,
    total_units: totalUnits,
    total_cost_value: totalCostValue,
    total_retail_value: totalRetailValue,
    potential_margin: round2(totalRetailValue - totalCostValue),
    warehouses: Array.from(whMap.values()).sort((a, b) => b.cost_value - a.cost_value),
    items: items.sort((a, b) => b.cost_value - a.cost_value),
  };
}

module.exports = {
  planTransfer,
  planStockCount,
  computeReorderShortfall,
  classifyDeadStock,
  computeWeightedValuation,
  round2,
};

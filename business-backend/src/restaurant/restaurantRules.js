/**
 * Pure business rules for Phase 7 Pack 3: restaurant_kitchen
 * (tables, KOT workflow, menu recipes & food cost %, wastage).
 */
const { isRealDate } = require('../finance/expenseRules');
const { round2 } = require('../purchasing/purchaseRules');

const TABLE_STATUSES = Object.freeze(['available', 'occupied', 'reserved', 'cleaning']);
const ORDER_TYPES = Object.freeze(['dine_in', 'takeaway', 'delivery']);
const KOT_STATUSES = Object.freeze(['pending', 'preparing', 'ready', 'served', 'cancelled']);

const KOT_TRANSITIONS = Object.freeze({
  pending: ['preparing', 'ready', 'served', 'cancelled'],
  preparing: ['ready', 'served', 'cancelled'],
  ready: ['served', 'cancelled'],
  served: [],
  cancelled: [],
});

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function conflict(message) {
  const err = new Error(message);
  err.statusCode = 409;
  return err;
}

function planTable(data = {}) {
  const tableNumber = String(data.table_number || data.tableNumber || '').trim();
  if (!tableNumber) throw badRequest('টেবিল নম্বর দিন');
  const capacity = Number(data.capacity ?? 4);
  if (!Number.isInteger(capacity) || capacity <= 0 || capacity > 100) {
    throw badRequest('টেবিলের আসন সংখ্যা ১ থেকে ১০০ এর মধ্যে হতে হবে');
  }
  const status = String(data.status || 'available').trim().toLowerCase();
  if (!TABLE_STATUSES.includes(status)) throw badRequest('অবৈধ টেবিল স্ট্যাটাস');
  return {
    tableNumber: tableNumber.slice(0, 40),
    name: data.name ? String(data.name).trim().slice(0, 100) : null,
    capacity,
    area: data.area ? String(data.area).trim().slice(0, 80) : 'Main Hall',
    status,
  };
}

function planKot(data = {}) {
  const orderType = String(data.order_type || data.orderType || 'dine_in').trim().toLowerCase();
  if (!ORDER_TYPES.includes(orderType)) throw badRequest('অর্ডারের ধরন dine_in, takeaway বা delivery হতে হবে');
  const rawItems = Array.isArray(data.items) ? data.items : [];
  if (rawItems.length === 0) throw badRequest('KOT-এ কমপক্ষে একটি খাবার যোগ করুন');

  let totalAmount = 0;
  const items = rawItems.map((it) => {
    const name = String(it.name || it.product_name || '').trim();
    if (!name) throw badRequest('প্রতিটি আইটেমের নাম দিন');
    const quantity = round2(Number(it.quantity || 0));
    if (!Number.isFinite(quantity) || quantity <= 0) throw badRequest('পরিমাণ শূন্যের বেশি হতে হবে');
    const unitPrice = round2(Number(it.unit_price ?? it.unitPrice ?? 0));
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw badRequest('দাম সঠিক সংখ্যা হতে হবে');
    const lineTotal = round2(quantity * unitPrice);
    totalAmount = round2(totalAmount + lineTotal);
    return {
      product_uuid: it.product_uuid || null,
      name: name.slice(0, 150),
      quantity,
      unit_price: unitPrice,
      line_total: lineTotal,
      notes: it.notes ? String(it.notes).trim().slice(0, 200) : null,
    };
  });

  const guestCount = Math.max(1, parseInt(data.guest_count || 1, 10) || 1);
  return {
    tableUuid: data.table_uuid || null,
    orderType,
    guestCount,
    items,
    totalAmount,
    notes: data.notes ? String(data.notes).trim().slice(0, 500) : null,
  };
}

function validateKotTransition(fromStatus, toStatus) {
  if (!KOT_STATUSES.includes(toStatus)) throw badRequest('অবৈধ KOT স্ট্যাটাস');
  if (fromStatus === toStatus) throw conflict('KOT ইতিমধ্যেই এই স্ট্যাটাসে আছে');
  const allowed = KOT_TRANSITIONS[fromStatus] || [];
  if (!allowed.includes(toStatus)) {
    throw conflict(`${fromStatus} থেকে ${toStatus} স্ট্যাটাসে পরিবর্তন করা যাবে না`);
  }
}

function computeRecipeCost({ yieldQty = 1, sellingPrice = 0, ingredients = [] } = {}) {
  const y = Number(yieldQty || 1);
  if (!Number.isFinite(y) || y <= 0) throw badRequest('Yield শূন্যের বেশি হতে হবে');
  const sell = round2(Number(sellingPrice || 0));
  const norm = (Array.isArray(ingredients) ? ingredients : []).map((ing) => {
    const qty = round2(Number(ing.quantity || 0));
    const unitCost = round2(Number(ing.unit_cost ?? ing.unitCost ?? 0));
    if (!Number.isFinite(qty) || qty <= 0) throw badRequest('উপাদানের পরিমাণ শূন্যের বেশি হতে হবে');
    if (!Number.isFinite(unitCost) || unitCost < 0) throw badRequest('উপাদানের মূল্য সঠিক সংখ্যা হতে হবে');
    const lineCost = round2(qty * unitCost);
    return {
      ingredient_product_uuid: ing.ingredient_product_uuid || ing.product_uuid || null,
      name: String(ing.name || '').trim().slice(0, 150),
      quantity: qty,
      unit: String(ing.unit || 'pcs').trim().slice(0, 30),
      unit_cost: unitCost,
      line_cost: lineCost,
    };
  });
  const totalFoodCost = round2(norm.reduce((s, i) => s + i.line_cost, 0));
  const costPerUnit = round2(totalFoodCost / y);
  const foodCostPct = sell > 0 ? Math.round((costPerUnit / sell) * 10000) / 100 : 0;
  return { yieldQty: y, sellingPrice: sell, ingredients: norm, totalFoodCost, costPerUnit, foodCostPct };
}

function planWastage(data = {}, { today } = {}) {
  const productUuid = String(data.product_uuid || data.productUuid || '').trim();
  if (!productUuid) throw badRequest('পণ্য নির্বাচন করুন');
  const quantity = round2(Number(data.quantity || 0));
  if (!Number.isFinite(quantity) || quantity <= 0) throw badRequest('নষ্ট পণ্যের পরিমাণ শূন্যের বেশি হতে হবে');
  const unitCost = round2(Number(data.unit_cost ?? data.unitCost ?? 0));
  if (!Number.isFinite(unitCost) || unitCost < 0) throw badRequest('ক্রয়মূল্য সঠিক সংখ্যা হতে হবে');
  const reason = String(data.reason || '').trim();
  if (!reason) throw badRequest('অপচয়/নষ্ট হওয়ার কারণ লিখুন');
  const wastageDate = String(data.wastage_date || data.wastageDate || today || '').trim().slice(0, 10);
  if (wastageDate && !isRealDate(wastageDate)) throw badRequest('তারিখ সঠিক YYYY-MM-DD ফরম্যাটে দিন');

  return {
    productUuid,
    warehouseUuid: data.warehouse_uuid || null,
    quantity,
    unitCost,
    totalCost: round2(quantity * unitCost),
    reason: reason.slice(0, 255),
    wastageDate: wastageDate || today || new Date().toISOString().slice(0, 10),
  };
}

module.exports = {
  TABLE_STATUSES,
  ORDER_TYPES,
  KOT_STATUSES,
  planTable,
  planKot,
  validateKotTransition,
  computeRecipeCost,
  planWastage,
};

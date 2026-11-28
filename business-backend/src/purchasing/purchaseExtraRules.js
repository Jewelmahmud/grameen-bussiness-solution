/**
 * Pure business rules for Phase 5 Item 6:
 * - Supplier Debit Notes
 * - Landed Cost allocation (freight, customs, insurance, handling)
 */
const { isRealDate } = require('../finance/expenseRules');
const { round2 } = require('./purchaseRules');

const COST_TYPES = Object.freeze(['freight', 'customs', 'insurance', 'handling', 'other']);
const ALLOCATION_METHODS = Object.freeze(['by_value', 'by_quantity', 'equal']);

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function planDebitNote(data = {}, { today } = {}) {
  const supplierUuid = String(data.supplier_uuid || data.supplierUuid || '').trim();
  if (!supplierUuid) throw badRequest('সরবরাহকারী নির্বাচন করুন');
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw badRequest('ডেবিট নোটের পরিমাণ শূন্যের বেশি হতে হবে');
  const reason = String(data.reason || '').trim();
  if (!reason) throw badRequest('ডেবিট নোটের কারণ লিখুন');
  const debitDate = String(data.debit_date || data.debitDate || today || '').trim().slice(0, 10);
  if (debitDate && !isRealDate(debitDate)) throw badRequest('তারিখ সঠিক YYYY-MM-DD ফরম্যাটে দিন');

  return {
    supplierUuid,
    poUuid: data.po_uuid || data.poUuid || null,
    amount: round2(amount),
    reason: reason.slice(0, 500),
    debitDate: debitDate || today || new Date().toISOString().slice(0, 10),
  };
}

function planLandedCost(data = {}) {
  const costType = String(data.cost_type || data.costType || 'freight').trim().toLowerCase();
  if (!COST_TYPES.includes(costType)) {
    throw badRequest('খরচের ধরন freight, customs, insurance, handling বা other হতে হবে');
  }
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw badRequest('খরচের পরিমাণ শূন্যের বেশি হতে হবে');
  const allocationMethod = String(data.allocation_method || data.allocationMethod || 'by_value').trim().toLowerCase();
  if (!ALLOCATION_METHODS.includes(allocationMethod)) {
    throw badRequest('বণ্টন পদ্ধতি by_value, by_quantity বা equal হতে হবে');
  }
  return {
    costType,
    amount: round2(amount),
    allocationMethod,
    notes: data.notes ? String(data.notes).trim().slice(0, 500) : null,
  };
}

/**
 * Allocates total landed cost across PO items by value, quantity, or equal split.
 */
function allocateLandedCost(items = [], totalLandedCost = 0, method = 'by_value') {
  const total = round2(Number(totalLandedCost || 0));
  if (!Array.isArray(items) || items.length === 0) return [];

  const weights = items.map((it) => {
    const qty = Number(it.quantity || 0);
    const cost = Number(it.unit_cost || 0);
    if (method === 'by_quantity') return Math.max(0, qty);
    if (method === 'equal') return 1;
    return Math.max(0, qty * cost);
  });
  const totalWeight = weights.reduce((s, w) => s + w, 0);

  let remaining = total;
  return items.map((it, idx) => {
    const qty = Number(it.quantity || 0);
    const unitCost = Number(it.unit_cost || 0);
    let allocated = 0;
    if (total > 0 && totalWeight > 0) {
      allocated = idx === items.length - 1
        ? round2(remaining)
        : round2((total * weights[idx]) / totalWeight);
      remaining = round2(remaining - allocated);
    }
    const landedUnitCost = qty > 0 ? round2(unitCost + allocated / qty) : unitCost;
    return {
      product_uuid: it.product_uuid,
      product_name: it.product_name || '',
      quantity: qty,
      unit_cost: round2(unitCost),
      allocated_cost: allocated,
      landed_unit_cost: landedUnitCost,
    };
  });
}

/**
 * How a landed cost raises cost prices: shared over the received lines whose product is still in stock,
 * then each share spread over the units on hand.
 * @param lines [{ product_uuid, product_name, quantity (received), unit_cost, on_hand, cost_price }]
 */
function planCostRaise(lines = [], amount = 0, method = 'by_value') {
  const inStock = lines.filter((l) => Number(l.on_hand) > 0 && Number(l.quantity) > 0);
  if (!inStock.length) {
    throw badRequest('এই অর্ডারের গৃহীত পণ্য এখন স্টকে নেই, তাই খরচটি পণ্যের মূল্যে যোগ করা যাবে না; খরচ হিসেবে লিখুন');
  }
  return allocateLandedCost(inStock, amount, method).map((share, i) => {
    const line = inStock[i];
    return {
      product_uuid: share.product_uuid,
      product_name: share.product_name,
      quantity: share.quantity,
      unit_cost: share.unit_cost,
      allocated: share.allocated_cost,
      on_hand: Number(line.on_hand),
      old_cost: round2(Number(line.cost_price || 0)),
      new_cost: round2(Number(line.cost_price || 0) + share.allocated_cost / Number(line.on_hand)),
    };
  });
}

module.exports = {
  planCostRaise,
  COST_TYPES,
  ALLOCATION_METHODS,
  planDebitNote,
  planLandedCost,
  allocateLandedCost,
};

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

/** Quantities keep three decimals (kg, metre). */
const round3 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 1000) / 1000;

/** Documents kept in sales.orders that are offers, not sales: they owe, sell and earn nothing. */
const NON_SALE_TYPES = Object.freeze(['quotation', 'proforma', 'sales_order']);

/** SQL condition on the sales.orders row aliased `alias` (empty: bare columns): it is a real sale. */
const isSaleSql = (alias) => `COALESCE(${alias ? `${alias}.` : ''}sale_type, 'pos') NOT IN (${NON_SALE_TYPES.map((t) => `'${t}'`).join(', ')})`;

const isSaleType = (saleType) => !NON_SALE_TYPES.includes(String(saleType || 'pos').trim().toLowerCase());

/**
 * Build a Delivery Challan from a confirmed sale order or quotation.
 * Challans track physical dispatch quantities and intentionally omit unit prices.
 */
function buildChallanDocument({ business = {}, order = {}, items = [], warehouse = {} } = {}) {
  const orderNumber = String(order.order_number || '');
  const challanNumber = /^(POS|ORD|QTN)-/i.test(orderNumber)
    ? orderNumber.replace(/^(POS|ORD|QTN)-/i, 'CHN-')
    : `CHN-${orderNumber || '0001'}`;

  let totalQty = 0;
  const challanItems = (items || []).map((item, idx) => {
    const qty = round2(item.quantity || 0);
    totalQty = round2(totalQty + qty);
    return {
      sl: idx + 1,
      product_uuid: item.product_uuid || null,
      product_name: item.product_name || item.name || '',
      sku: item.sku || '',
      quantity: qty,
      notes: item.notes || null,
    };
  });

  return {
    challan_number: challanNumber,
    order_uuid: order.order_uuid || null,
    order_number: orderNumber,
    challan_date: order.order_date ? String(order.order_date).slice(0, 10) : '',
    business: {
      name: business.business_name || business.business_name_en || '',
      address: business.address || '',
      phone: business.phone || '',
    },
    warehouse: {
      warehouse_uuid: warehouse.warehouse_uuid || order.warehouse_uuid || null,
      name: warehouse.name || order.warehouse_name || 'প্রধান গুদাম',
    },
    customer: {
      name: order.customer_name || 'সাধারণ ক্রেতা',
      phone: order.customer_phone || '',
      address: order.customer_address || '',
    },
    items: challanItems,
    total_quantity: totalQty,
    notes: order.notes || null,
  };
}

/**
 * Validates a partial delivery against ordered quantities minus already-delivered quantities.
 */
function planPartialDelivery({ orderedItems = [], alreadyDelivered = {}, requestedItems = [] } = {}) {
  if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
    const err = new Error('কমপক্ষে একটি পণ্য ডেলিভারি তালিকায় দিন');
    err.statusCode = 400;
    throw err;
  }
  const byProd = new Map();
  for (const oi of orderedItems) {
    const key = String(oi.product_uuid);
    const prev = byProd.get(key);
    byProd.set(key, {
      product_uuid: oi.product_uuid,
      product_name: oi.product_name || oi.name || '',
      ordered: round3((prev ? prev.ordered : 0) + Number(oi.quantity || 0)),
    });
  }

  // Two lines of one product count together, so what is left is checked against their sum.
  const wanted = new Map();
  for (const line of requestedItems) {
    const key = String(line.product_uuid || '');
    const qty = Number(line.quantity || 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      const err = new Error('ডেলিভারি পরিমাণ শূন্যের বেশি হতে হবে');
      err.statusCode = 400;
      throw err;
    }
    wanted.set(key, round3((wanted.get(key) || 0) + qty));
  }

  const out = [];
  for (const [key, quantity] of wanted) {
    const ordered = byProd.get(key);
    if (!ordered) {
      const err = new Error('অর্ডারে নেই এমন পণ্য ডেলিভারি করা যাবে না');
      err.statusCode = 400;
      throw err;
    }
    const qty = quantity;
    const prevDelivered = round3(Number(alreadyDelivered[key] || 0));
    const remaining = round3(ordered.ordered - prevDelivered);
    if (qty > remaining) {
      const err = new Error(`${ordered.product_name || 'পণ্য'}-এর অবশিষ্ট ডেলিভারি পরিমাণ ${remaining}`);
      err.statusCode = 400;
      throw err;
    }
    out.push({
      product_uuid: ordered.product_uuid,
      product_name: ordered.product_name,
      quantity: qty,
    });
  }
  return out;
}

module.exports = { buildChallanDocument, planPartialDelivery, round2, NON_SALE_TYPES, isSaleSql, isSaleType };

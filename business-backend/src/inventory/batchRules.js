const SecurityUtils = require('../utils/security');
const { isRealDate } = require('../finance/expenseRules');

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });

function diffDays(earlier, later) {
  if (!isRealDate(earlier) || !isRealDate(later)) return null;
  const ms = new Date(`${later}T00:00:00Z`).getTime() - new Date(`${earlier}T00:00:00Z`).getTime();
  return Math.round(ms / 86400000);
}

/** Classify a batch's expiry status against today (YYYY-MM-DD) and lookahead window. */
function classifyBatchExpiry(expiryDate, today, soonDays = 30) {
  if (!expiryDate || !isRealDate(String(expiryDate).slice(0, 10))) {
    return { status: 'no_expiry', days_remaining: null };
  }
  const exp = String(expiryDate).slice(0, 10);
  const daysRemaining = diffDays(today, exp);
  const windowDays = Math.max(1, Math.min(365, Number(soonDays) || 30));
  if (daysRemaining < 0) return { status: 'expired', days_remaining: daysRemaining };
  if (daysRemaining <= windowDays) return { status: 'expiring_soon', days_remaining: daysRemaining };
  return { status: 'ok', days_remaining: daysRemaining };
}

/**
 * Extract batch records from `attributes.batches`, falling back seamlessly to legacy
 * top-level `batch_number` / `expiry_date` columns on `catalog.products`.
 */
function normalizeBatches(productRow = {}) {
  const attrs = productRow.attributes && typeof productRow.attributes === 'object' ? productRow.attributes : {};
  if (Array.isArray(attrs.batches) && attrs.batches.length > 0) {
    return attrs.batches.map((b) => ({
      batch_id: b.batch_id,
      batch_number: String(b.batch_number || ''),
      manufacture_date: b.manufacture_date ? String(b.manufacture_date).slice(0, 10) : null,
      expiry_date: b.expiry_date ? String(b.expiry_date).slice(0, 10) : null,
      quantity: round2(b.quantity ?? 0),
      warehouse_uuid: b.warehouse_uuid || null,
      notes: b.notes || null,
      created_at: b.created_at || null,
    }));
  }
  if (productRow.batch_number || productRow.expiry_date) {
    return [{
      batch_id: 'primary',
      batch_number: String(productRow.batch_number || 'DEFAULT'),
      manufacture_date: productRow.manufacture_date ? String(productRow.manufacture_date).slice(0, 10) : null,
      expiry_date: productRow.expiry_date ? String(productRow.expiry_date).slice(0, 10) : null,
      quantity: round2(productRow.stock_quantity ?? 0),
      warehouse_uuid: productRow.warehouse_uuid || null,
      notes: null,
      created_at: productRow.created_at || null,
    }];
  }
  return [];
}

/** First-Expired-First-Out sort: earliest expiry_date first; batches without expiry last. */
function sortFefo(batches = []) {
  return [...batches].sort((a, b) => {
    const expA = a.expiry_date || '9999-12-31';
    const expB = b.expiry_date || '9999-12-31';
    if (expA !== expB) return expA.localeCompare(expB);
    return String(a.batch_number || '').localeCompare(String(b.batch_number || ''));
  });
}

/** Pick earliest-expiring active batch (quantity > 0) for top-level column sync. */
function earliestActiveBatch(batches = []) {
  const sorted = sortFefo(batches);
  return sorted.find((b) => Number(b.quantity || 0) > 0) || sorted[0] || null;
}

/** Validate batch input fields before saving. */
function validateBatchInput(data = {}, { partial = false } = {}) {
  const batchNumber = data.batch_number !== undefined
    ? SecurityUtils.sanitizeString(String(data.batch_number || ''), { maxLength: 100 }).trim()
    : undefined;
  if (!partial && !batchNumber) {
    throw bad('ব্যাচ নম্বর প্রয়োজন');
  }

  const expiryDate = data.expiry_date !== undefined && data.expiry_date !== ''
    ? String(data.expiry_date).slice(0, 10)
    : (partial ? undefined : null);
  if (!partial && !expiryDate) {
    throw bad('মেয়াদ শেষের তারিখ প্রয়োজন (expiry_date)');
  }
  if (expiryDate && !isRealDate(expiryDate)) {
    throw bad('মেয়াদ শেষের তারিখ অবৈধ');
  }

  const mfgDate = data.manufacture_date !== undefined && data.manufacture_date !== ''
    ? String(data.manufacture_date).slice(0, 10)
    : (data.manufacture_date === null ? null : undefined);
  if (mfgDate && !isRealDate(mfgDate)) {
    throw bad('উৎপাদনের তারিখ অবৈধ');
  }
  if (mfgDate && expiryDate && mfgDate > expiryDate) {
    throw bad('উৎপাদনের তারিখ মেয়াদ শেষের তারিখের পরে হতে পারবে না');
  }

  let quantity;
  if (data.quantity !== undefined) {
    const q = Number(data.quantity);
    if (!Number.isFinite(q) || q < 0) {
      throw bad('পরিমাণ শূন্য বা তার বেশি হতে হবে');
    }
    quantity = round2(q);
  } else if (!partial) {
    quantity = 0;
  }

  if (data.warehouse_uuid && !SecurityUtils.isValidUUID(data.warehouse_uuid)) {
    throw bad('অবৈধ গুদাম UUID');
  }

  return {
    batch_number: batchNumber,
    manufacture_date: mfgDate === undefined && !partial ? null : mfgDate,
    expiry_date: expiryDate,
    quantity,
    warehouse_uuid: data.warehouse_uuid || null,
    notes: data.notes !== undefined
      ? (data.notes ? SecurityUtils.sanitizeString(String(data.notes), { maxLength: 500 }) : null)
      : undefined,
  };
}

/** Compute summary counts and stock-at-risk cost values across normalized batch rows. */
function summarizeBatches(rows = []) {
  let expiredCount = 0;
  let soonCount = 0;
  let okCount = 0;
  let expiredValue = 0;
  let soonValue = 0;
  let totalValue = 0;

  for (const r of rows) {
    const val = round2(Number(r.quantity || 0) * Number(r.cost_price || 0));
    totalValue = round2(totalValue + val);
    if (r.status === 'expired') {
      expiredCount += 1;
      expiredValue = round2(expiredValue + val);
    } else if (r.status === 'expiring_soon') {
      soonCount += 1;
      soonValue = round2(soonValue + val);
    } else if (r.status === 'ok') {
      okCount += 1;
    }
  }

  return {
    total_batches: rows.length,
    expired_count: expiredCount,
    expiring_soon_count: soonCount,
    ok_count: okCount,
    expired_value: expiredValue,
    expiring_soon_value: soonValue,
    total_value: totalValue,
  };
}

module.exports = {
  classifyBatchExpiry,
  normalizeBatches,
  sortFefo,
  earliestActiveBatch,
  validateBatchInput,
  summarizeBatches,
  round2,
};

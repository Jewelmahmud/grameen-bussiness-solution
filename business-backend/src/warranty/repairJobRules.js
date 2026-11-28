const SecurityUtils = require('../utils/security');
const { isIsoDate, todayInDhaka } = require('../warranty/warrantyRules');

const JOB_STATUSES = Object.freeze([
  'received',
  'diagnosed',
  'waiting_parts',
  'in_repair',
  'ready',
  'delivered',
  'cancelled',
]);

const JOB_MOVES = Object.freeze({
  received: ['diagnosed', 'waiting_parts', 'in_repair', 'ready', 'cancelled'],
  diagnosed: ['waiting_parts', 'in_repair', 'ready', 'cancelled'],
  waiting_parts: ['in_repair', 'ready', 'cancelled'],
  in_repair: ['waiting_parts', 'ready', 'cancelled'],
  ready: ['in_repair', 'delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
});

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });

function nonNeg(value, label) {
  const n = round2(value ?? 0);
  if (!Number.isFinite(n) || n < 0) throw bad(`${label} শূন্য বা তার বেশি হতে হবে`);
  return n;
}

function computeJobTotals({ parts_cost = 0, labor_cost = 0, advance_paid = 0 } = {}) {
  const parts = round2(parts_cost);
  const labor = round2(labor_cost);
  const total = round2(parts + labor);
  const advance = round2(advance_paid);
  return {
    parts_cost: parts,
    labor_cost: labor,
    total_cost: total,
    advance_paid: advance,
    due_amount: Math.max(0, round2(total - advance)),
  };
}

function planCreateJob(data = {}, today = todayInDhaka()) {
  const customerName = SecurityUtils.sanitizeString(String(data.customer_name || ''), { maxLength: 200 });
  const customerPhone = SecurityUtils.sanitizeString(String(data.customer_phone || ''), { maxLength: 40 });
  const deviceName = SecurityUtils.sanitizeString(String(data.device_name || ''), { maxLength: 200 });
  const problem = SecurityUtils.sanitizeString(String(data.problem_description || ''), { maxLength: 2000 });

  if (!customerName) throw bad('গ্রাহকের নাম দিন');
  if (!customerPhone) throw bad('গ্রাহকের মোবাইল নম্বর দিন');
  if (!deviceName) throw bad('ডিভাইস বা পণ্যের নাম দিন');
  if (!problem) throw bad('সমস্যার বিবরণ দিন');

  const estimatedCost = nonNeg(data.estimated_cost, 'আনুমানিক খরচ');
  const partsCost = nonNeg(data.parts_cost, 'পার্টস খরচ');
  const laborCost = nonNeg(data.labor_cost, 'সার্ভিস চার্জ');
  const advancePaid = nonNeg(data.advance_paid, 'অগ্রিম');
  const receivedDate = data.received_date || today;
  const promisedDate = data.promised_date || null;

  if (!isIsoDate(String(receivedDate))) throw bad('গ্রহণের তারিখ সঠিক নয়');
  if (promisedDate && !isIsoDate(String(promisedDate))) throw bad('সম্ভাব্য ডেলিভারির তারিখ সঠিক নয়');
  if (data.warranty_uuid && !SecurityUtils.isValidUUID(String(data.warranty_uuid))) {
    throw bad('অবৈধ ওয়ারেন্টি UUID');
  }
  if (data.customer_uuid && !SecurityUtils.isValidUUID(String(data.customer_uuid))) {
    throw bad('অবৈধ গ্রাহক UUID');
  }

  return {
    warranty_uuid: data.warranty_uuid || null,
    customer_uuid: data.customer_uuid || null,
    customer_name: customerName,
    customer_phone: customerPhone,
    device_name: deviceName,
    device_model: data.device_model ? SecurityUtils.sanitizeString(String(data.device_model), { maxLength: 150 }) : null,
    serial_or_imei: data.serial_or_imei ? SecurityUtils.sanitizeString(String(data.serial_or_imei), { maxLength: 100 }) : null,
    problem_description: problem,
    diagnosis: data.diagnosis ? SecurityUtils.sanitizeString(String(data.diagnosis), { maxLength: 2000 }) : null,
    technician_name: data.technician_name ? SecurityUtils.sanitizeString(String(data.technician_name), { maxLength: 150 }) : null,
    estimated_cost: estimatedCost,
    parts_cost: partsCost,
    labor_cost: laborCost,
    total_cost: round2(partsCost + laborCost),
    advance_paid: advancePaid,
    received_date: receivedDate,
    promised_date: promisedDate,
    notes: data.notes ? SecurityUtils.sanitizeString(String(data.notes), { maxLength: 1000 }) : null,
  };
}

function planUpdateJob(current, patch = {}, today = todayInDhaka()) {
  const curStatus = current.status || 'received';
  const nextStatus = patch.status !== undefined ? String(patch.status) : curStatus;
  if (patch.status !== undefined && patch.status !== curStatus) {
    if (!JOB_STATUSES.includes(nextStatus)) {
      throw bad('অবৈধ জব অবস্থা');
    }
    const allowed = JOB_MOVES[curStatus] || [];
    if (!allowed.includes(nextStatus)) {
      throw bad(`অবস্থা '${curStatus}' থেকে '${nextStatus}' এ পরিবর্তন করা যায় না`);
    }
  }

  const partsCost = patch.parts_cost !== undefined ? nonNeg(patch.parts_cost, 'পার্টস খরচ') : round2(current.parts_cost);
  const laborCost = patch.labor_cost !== undefined ? nonNeg(patch.labor_cost, 'সার্ভিস চার্জ') : round2(current.labor_cost);
  const advancePaid = patch.advance_paid !== undefined ? nonNeg(patch.advance_paid, 'অগ্রিম') : round2(current.advance_paid);
  const estimatedCost = patch.estimated_cost !== undefined ? nonNeg(patch.estimated_cost, 'আনুমানিক খরচ') : round2(current.estimated_cost);
  const totalCost = round2(partsCost + laborCost);

  let promisedDate = current.promised_date ? String(current.promised_date).slice(0, 10) : null;
  if (patch.promised_date !== undefined) {
    if (patch.promised_date && !isIsoDate(String(patch.promised_date))) {
      throw bad('সম্ভাব্য ডেলিভারির তারিখ সঠিক নয়');
    }
    promisedDate = patch.promised_date || null;
  }

  let deliveredDate = current.delivered_date ? String(current.delivered_date).slice(0, 10) : null;
  if (nextStatus === 'delivered' && !deliveredDate) {
    deliveredDate = today;
  }

  return {
    status: nextStatus,
    diagnosis: patch.diagnosis !== undefined
      ? (patch.diagnosis ? SecurityUtils.sanitizeString(String(patch.diagnosis), { maxLength: 2000 }) : null)
      : current.diagnosis,
    technician_name: patch.technician_name !== undefined
      ? (patch.technician_name ? SecurityUtils.sanitizeString(String(patch.technician_name), { maxLength: 150 }) : null)
      : current.technician_name,
    estimated_cost: estimatedCost,
    parts_cost: partsCost,
    labor_cost: laborCost,
    total_cost: totalCost,
    advance_paid: advancePaid,
    promised_date: promisedDate,
    delivered_date: deliveredDate,
    notes: patch.notes !== undefined
      ? (patch.notes ? SecurityUtils.sanitizeString(String(patch.notes), { maxLength: 1000 }) : null)
      : current.notes,
  };
}

module.exports = {
  JOB_STATUSES,
  JOB_MOVES,
  computeJobTotals,
  planCreateJob,
  planUpdateJob,
};

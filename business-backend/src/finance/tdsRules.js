/**
 * Pure business rules for Bangladesh TDS (Tax Deducted at Source / Withholding Tax).
 */
const { isRealDate } = require('./expenseRules');
const { round2 } = require('../purchasing/purchaseRules');

const TDS_SECTIONS = Object.freeze([
  { code: 'SEC_52', label: 'ধারা ৫২ — পণ্য সরবরাহ (Supply of Goods)', defaultRate: 3 },
  { code: 'SEC_52AA', label: 'ধারা ৫২এএ — সেবা প্রদান (Services)', defaultRate: 10 },
  { code: 'SEC_53A', label: 'ধারা ৫৩এ — বাড়ি/দোকান ভাড়া (Rent)', defaultRate: 5 },
  { code: 'SEC_53E', label: 'ধারা ৫৩ই — কমিশন ও ডিসকাউন্ট (Commission)', defaultRate: 10 },
  { code: 'CUSTOM', label: 'অন্যান্য (Custom)', defaultRate: 0 },
]);

const PARTY_TYPES = Object.freeze(['supplier', 'customer', 'other']);

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function computeTds(baseAmount, tdsRate) {
  const base = Number(baseAmount);
  const rate = Number(tdsRate);
  if (!Number.isFinite(base) || base <= 0) throw badRequest('মূল টাকার পরিমাণ শূন্যের বেশি হতে হবে');
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw badRequest('TDS হার ০% থেকে ১০০% এর মধ্যে হতে হবে');
  const tdsAmount = round2((base * rate) / 100);
  const netPayable = round2(base - tdsAmount);
  return { baseAmount: round2(base), tdsRate: round2(rate), tdsAmount, netPayable };
}

function planTdsDeduction(data = {}, { today } = {}) {
  const partyName = String(data.party_name || data.partyName || '').trim();
  if (!partyName) throw badRequest('পার্টির নাম দিন');
  const partyType = String(data.party_type || data.partyType || 'supplier').trim().toLowerCase();
  if (!PARTY_TYPES.includes(partyType)) throw badRequest('পার্টির ধরন supplier, customer বা other হতে হবে');
  const sectionCode = String(data.section_code || data.sectionCode || 'SEC_52').trim().toUpperCase().slice(0, 40);
  const deductionDate = String(data.deduction_date || data.deductionDate || today || '').trim().slice(0, 10);
  if (deductionDate && !isRealDate(deductionDate)) throw badRequest('কর্তনের তারিখ সঠিক YYYY-MM-DD ফরম্যাটে দিন');

  const calc = computeTds(data.base_amount ?? data.baseAmount, data.tds_rate ?? data.tdsRate ?? 0);
  return {
    sectionCode,
    partyType,
    partyName: partyName.slice(0, 150),
    partyTin: data.party_tin ? String(data.party_tin).trim().slice(0, 50) : null,
    deductionDate: deductionDate || today || new Date().toISOString().slice(0, 10),
    baseAmount: calc.baseAmount,
    tdsRate: calc.tdsRate,
    tdsAmount: calc.tdsAmount,
    referenceNumber: data.reference_number ? String(data.reference_number).trim().slice(0, 80) : null,
    notes: data.notes ? String(data.notes).trim().slice(0, 500) : null,
  };
}

module.exports = { TDS_SECTIONS, PARTY_TYPES, computeTds, planTdsDeduction };

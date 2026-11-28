/**
 * Pure business rules for Phase 7 Pack 4: distribution_dealer
 */
const { round2 } = require('../purchasing/purchaseRules');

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

function planTerritory(data = {}) {
  const code = String(data.code || '').trim().toUpperCase();
  const name = String(data.name || '').trim();
  if (!code) throw badRequest('টেরিটরি কোড দিন');
  if (!name) throw badRequest('টেরিটরির নাম দিন');
  return {
    code: code.slice(0, 40),
    name: name.slice(0, 150),
    region: data.region ? String(data.region).trim().slice(0, 100) : null,
  };
}

function planSalesRep(data = {}) {
  const name = String(data.name || '').trim();
  const phone = String(data.phone || '').trim();
  if (!name) throw badRequest('বিক্রয় প্রতিনিধির নাম দিন');
  if (!phone) throw badRequest('ফোন নম্বর দিন');
  const monthlyTarget = round2(Number(data.monthly_target ?? data.monthlyTarget ?? 0));
  const commissionRate = round2(Number(data.commission_rate ?? data.commissionRate ?? 0));
  if (monthlyTarget < 0 || commissionRate < 0 || commissionRate > 100) {
    throw badRequest('টার্গেট বা কমিশনের হার সঠিক নয়');
  }
  return {
    name: name.slice(0, 150),
    phone: phone.slice(0, 30),
    territoryUuid: data.territory_uuid || null,
    monthlyTarget,
    commissionRate,
  };
}

function planDealer(data = {}) {
  const dealerCode = String(data.dealer_code || data.dealerCode || '').trim().toUpperCase();
  const name = String(data.name || '').trim();
  const phone = String(data.phone || '').trim();
  if (!dealerCode) throw badRequest('ডিলার কোড দিন');
  if (!name) throw badRequest('ডিলারের নাম দিন');
  if (!phone) throw badRequest('ফোন নম্বর দিন');
  const creditLimit = round2(Number(data.credit_limit ?? data.creditLimit ?? 0));
  const commissionRate = round2(Number(data.commission_rate ?? data.commissionRate ?? 0));
  if (creditLimit < 0 || commissionRate < 0 || commissionRate > 100) {
    throw badRequest('ক্রেডিট লিমিট বা কমিশন হার সঠিক নয়');
  }
  return {
    dealerCode: dealerCode.slice(0, 40),
    name: name.slice(0, 150),
    phone: phone.slice(0, 30),
    address: data.address ? String(data.address).trim().slice(0, 500) : null,
    territoryUuid: data.territory_uuid || null,
    repUuid: data.rep_uuid || null,
    creditLimit,
    commissionRate,
  };
}

function computeDealerOrder({ subtotal, commissionRate = 0, paidAmount = 0, currentDue = 0, creditLimit = 0 }) {
  const sub = round2(Number(subtotal || 0));
  if (!Number.isFinite(sub) || sub <= 0) throw badRequest('অর্ডারের পরিমাণ শূন্যের বেশি হতে হবে');
  const rate = round2(Number(commissionRate || 0));
  const commissionAmount = round2((sub * rate) / 100);
  const netAmount = round2(sub - commissionAmount);
  const paid = round2(Number(paidAmount || 0));
  if (!Number.isFinite(paid) || paid < 0 || paid > netAmount) {
    throw badRequest('পরিশোধিত টাকা ০ থেকে নিট বিলের মধ্যে হতে হবে');
  }
  const dueAdded = round2(netAmount - paid);
  const projectedDue = round2(Number(currentDue || 0) + dueAdded);
  if (Number(creditLimit || 0) > 0 && projectedDue > Number(creditLimit)) {
    throw conflict(`ডিলারের ক্রেডিট লিমিট (${creditLimit}) অতিক্রম করেছে`);
  }
  return { subtotal: sub, commissionAmount, netAmount, paidAmount: paid, dueAdded };
}

module.exports = { planTerritory, planSalesRep, planDealer, computeDealerOrder };

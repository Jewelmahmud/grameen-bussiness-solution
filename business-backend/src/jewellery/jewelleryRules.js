/**
 * Pure business rules for Phase 7 Pack 5: precious_metals (Bangladesh Jewellery: Bhori/Gram, Karat, Making Charge, Old-Gold Exchange)
 */
const { round2 } = require('../purchasing/purchaseRules');

const GRAMS_PER_BHORI = 11.664;
const METAL_TYPES = Object.freeze(['gold', 'silver', 'platinum']);
const KARATS = Object.freeze(['22K', '21K', '18K', 'traditional', '999', '925']);

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

const bhoriToGrams = (bhori) => Math.round(Number(bhori || 0) * GRAMS_PER_BHORI * 1000) / 1000;
const gramsToBhori = (grams) => Math.round((Number(grams || 0) / GRAMS_PER_BHORI) * 10000) / 10000;

function computeJewelleryQuote({
  grossWeightGram = 0,
  stoneWeightGram = 0,
  ratePerGram = 0,
  makingCharge = 0,
  stoneCharge = 0,
  vatRatePct = 5,
  oldGoldCredit = 0,
} = {}) {
  const gross = Number(grossWeightGram);
  const stone = Number(stoneWeightGram || 0);
  const rate = Number(ratePerGram);
  if (!Number.isFinite(gross) || gross <= 0) throw badRequest('মোট ওজন (গ্রাম) শূন্যের বেশি হতে হবে');
  if (!Number.isFinite(stone) || stone < 0 || stone > gross) throw badRequest('পাথরের ওজন মোট ওজনের বেশি হতে পারবে না');
  if (!Number.isFinite(rate) || rate <= 0) throw badRequest('প্রতি গ্রামের দর শূন্যের বেশি হতে হবে');

  const netWeightGram = Math.round((gross - stone) * 1000) / 1000;
  const metalValue = round2(netWeightGram * rate);
  const making = round2(Math.max(0, Number(makingCharge || 0)));
  const stoneChg = round2(Math.max(0, Number(stoneCharge || 0)));
  const taxable = round2(metalValue + making + stoneChg);
  const vatAmount = round2((taxable * Math.max(0, Number(vatRatePct || 0))) / 100);
  const grossTotal = round2(taxable + vatAmount);
  const credit = round2(Math.max(0, Number(oldGoldCredit || 0)));
  const netPayable = round2(Math.max(0, grossTotal - credit));

  return {
    grossWeightGram: gross,
    stoneWeightGram: stone,
    netWeightGram,
    netWeightBhori: gramsToBhori(netWeightGram),
    ratePerGram: round2(rate),
    metalValue,
    makingCharge: making,
    stoneCharge: stoneChg,
    vatAmount,
    grossTotal,
    oldGoldCredit: credit,
    netPayable,
  };
}

function computeOldGoldExchange({ grossWeightGram = 0, meltingLossPct = 15, ratePerGram = 0 } = {}) {
  const gross = Number(grossWeightGram);
  const lossPct = Number(meltingLossPct ?? 15);
  const rate = Number(ratePerGram);
  if (!Number.isFinite(gross) || gross <= 0) throw badRequest('পুরাতন স্বর্ণের ওজন শূন্যের বেশি হতে হবে');
  if (!Number.isFinite(lossPct) || lossPct < 0 || lossPct >= 100) throw badRequest('মেল্টিং লস ০% থেকে ৯৯% এর মধ্যে হতে হবে');
  if (!Number.isFinite(rate) || rate <= 0) throw badRequest('প্রতি গ্রামের দর শূন্যের বেশি হতে হবে');

  const netWeightGram = Math.round(gross * (1 - lossPct / 100) * 1000) / 1000;
  const exchangeValue = round2(netWeightGram * rate);
  return { grossWeightGram: gross, meltingLossPct: lossPct, netWeightGram, exchangeValue };
}

module.exports = {
  GRAMS_PER_BHORI,
  METAL_TYPES,
  KARATS,
  bhoriToGrams,
  gramsToBhori,
  computeJewelleryQuote,
  computeOldGoldExchange,
};

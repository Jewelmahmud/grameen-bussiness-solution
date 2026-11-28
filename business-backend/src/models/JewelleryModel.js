const SafeQuery = require('../utils/safeQuery');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { round2 } = require('../purchasing/purchaseRules');
const {
  GRAMS_PER_BHORI,
  METAL_TYPES,
  computeJewelleryQuote,
} = require('../jewellery/jewelleryRules');

function httpErr(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class JewelleryModel {
  static async listRates(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT rate_uuid, metal_type, karat, rate_date::text AS rate_date,
              rate_per_gram, rate_per_bhori, created_at
       FROM jewellery.metal_rates
       WHERE tenant_uuid = $1 AND business_uuid = $2
       ORDER BY rate_date DESC, metal_type, karat
       LIMIT 50`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async upsertRate(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const metalType = String(data.metal_type || 'gold').trim().toLowerCase();
    if (!METAL_TYPES.includes(metalType)) throw httpErr('ধাতুর ধরন gold, silver বা platinum হতে হবে', 400);
    const karat = String(data.karat || '22K').trim().slice(0, 30);
    const rateDate = String(data.rate_date || todayInDhaka()).slice(0, 10);

    let ratePerGram = Number(data.rate_per_gram || 0);
    let ratePerBhori = Number(data.rate_per_bhori || 0);
    if (ratePerGram > 0 && !(ratePerBhori > 0)) ratePerBhori = round2(ratePerGram * GRAMS_PER_BHORI);
    else if (ratePerBhori > 0 && !(ratePerGram > 0)) ratePerGram = round2(ratePerBhori / GRAMS_PER_BHORI);
    if (!(ratePerGram > 0)) throw httpErr('প্রতি গ্রাম বা ভরির দর দিন', 400);

    const res = await SafeQuery.execute(
      `INSERT INTO jewellery.metal_rates
         (tenant_uuid, business_uuid, metal_type, karat, rate_date, rate_per_gram, rate_per_bhori, created_by_uuid)
       VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8)
       ON CONFLICT (tenant_uuid, business_uuid, metal_type, karat, rate_date)
       DO UPDATE SET rate_per_gram = EXCLUDED.rate_per_gram, rate_per_bhori = EXCLUDED.rate_per_bhori
       RETURNING rate_uuid, metal_type, karat, rate_date::text AS rate_date, rate_per_gram, rate_per_bhori`,
      [tenantUuid, businessUuid, metalType, karat, rateDate, round2(ratePerGram), round2(ratePerBhori), userUuid || null],
    );
    return res.rows[0];
  }

  static async listTransactions(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT tx_uuid, tx_number, tx_type, customer_name, customer_phone, metal_type, karat,
              gross_weight_gram, stone_weight_gram, net_weight_gram, rate_per_gram,
              metal_value, making_charge, stone_charge, vat_amount, old_gold_credit, net_payable,
              tx_date::text AS tx_date, notes, created_at
       FROM jewellery.transactions
       WHERE tenant_uuid = $1 AND business_uuid = $2
       ORDER BY tx_date DESC, created_at DESC LIMIT 100`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async createTransaction(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const customerName = String(data.customer_name || '').trim();
    if (!customerName) throw httpErr('গ্রাহকের নাম দিন', 400);
    const txType = String(data.tx_type || 'sale').trim().toLowerCase();
    if (!['sale', 'old_gold_exchange', 'custom_order'].includes(txType)) throw httpErr('অবৈধ লেনদেনের ধরন', 400);

    const quote = computeJewelleryQuote({
      grossWeightGram: data.gross_weight_gram,
      stoneWeightGram: data.stone_weight_gram ?? 0,
      ratePerGram: data.rate_per_gram,
      makingCharge: data.making_charge ?? 0,
      stoneCharge: data.stone_charge ?? 0,
      vatRatePct: data.vat_rate_pct ?? 5,
      oldGoldCredit: data.old_gold_credit ?? 0,
    });

    return SafeQuery.transaction(async (client) => {
      const month = todayInDhaka().slice(0, 7).replace('-', '');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`jewellery.tx:${tenantUuid}:${businessUuid}`]);
      const cnt = await client.query(
        `SELECT COUNT(*) AS cnt FROM jewellery.transactions WHERE tenant_uuid = $1 AND business_uuid = $2`,
        [tenantUuid, businessUuid],
      );
      const txNumber = `JWL-${month}-${String(Number(cnt.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;
      const txDate = String(data.tx_date || todayInDhaka()).slice(0, 10);

      const res = await client.query(
        `INSERT INTO jewellery.transactions
           (tenant_uuid, business_uuid, tx_number, tx_type, customer_name, customer_phone,
            metal_type, karat, gross_weight_gram, stone_weight_gram, net_weight_gram,
            rate_per_gram, metal_value, making_charge, stone_charge, vat_amount,
            old_gold_credit, net_payable, tx_date, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::date,$20,$21)
         RETURNING tx_uuid, tx_number, tx_type, customer_name, metal_type, karat,
                   net_weight_gram, metal_value, making_charge, vat_amount, old_gold_credit, net_payable,
                   tx_date::text AS tx_date`,
        [
          tenantUuid, businessUuid, txNumber, txType, customerName.slice(0, 150),
          data.customer_phone ? String(data.customer_phone).trim().slice(0, 30) : null,
          String(data.metal_type || 'gold').slice(0, 20),
          String(data.karat || '22K').slice(0, 30),
          quote.grossWeightGram, quote.stoneWeightGram, quote.netWeightGram,
          quote.ratePerGram, quote.metalValue, quote.makingCharge, quote.stoneCharge,
          quote.vatAmount, quote.oldGoldCredit, quote.netPayable, txDate,
          data.notes ? String(data.notes).trim().slice(0, 500) : null, userUuid || null,
        ],
      );
      return res.rows[0];
    });
  }
}

module.exports = JewelleryModel;

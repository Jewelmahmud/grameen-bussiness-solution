const TenantContext = require('../utils/tenantContext');
const JewelleryModel = require('../models/JewelleryModel');
const { computeJewelleryQuote, computeOldGoldExchange } = require('../jewellery/jewelleryRules');

class JewelleryController {
  async listRates(req, res) {
    try { return res.json({ success: true, data: await JewelleryModel.listRates(await TenantContext.resolveScope(req, { requireWrite: false })) }); }
    catch (e) { return TenantContext.sendError(res, e, 'স্বর্ণের দর লোড ব্যর্থ'); }
  }

  async upsertRate(req, res) {
    try { return res.status(201).json({ success: true, data: await JewelleryModel.upsertRate(await TenantContext.resolveScope(req), req.body || {}, req.user?.id) }); }
    catch (e) { return TenantContext.sendError(res, e, 'স্বর্ণের দর সংরক্ষণ ব্যর্থ'); }
  }

  async calculate(req, res) {
    try {
      const b = req.body || {};
      const data = b.mode === 'old_gold_exchange'
        ? computeOldGoldExchange({ grossWeightGram: b.gross_weight_gram, meltingLossPct: b.melting_loss_pct, ratePerGram: b.rate_per_gram })
        : computeJewelleryQuote({
          grossWeightGram: b.gross_weight_gram,
          stoneWeightGram: b.stone_weight_gram,
          ratePerGram: b.rate_per_gram,
          makingCharge: b.making_charge,
          stoneCharge: b.stone_charge,
          vatRatePct: b.vat_rate_pct,
          oldGoldCredit: b.old_gold_credit,
        });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'হিসাব করতে ব্যর্থ'); }
  }

  async listTransactions(req, res) {
    try { return res.json({ success: true, data: await JewelleryModel.listTransactions(await TenantContext.resolveScope(req, { requireWrite: false })) }); }
    catch (e) { return TenantContext.sendError(res, e, 'অলংকার লেনদেন লোড ব্যর্থ'); }
  }

  async createTransaction(req, res) {
    try { return res.status(201).json({ success: true, data: await JewelleryModel.createTransaction(await TenantContext.resolveScope(req), req.body || {}, req.user?.id) }); }
    catch (e) { return TenantContext.sendError(res, e, 'অলংকার লেনদেন সংরক্ষণ ব্যর্থ'); }
  }
}

module.exports = new JewelleryController();

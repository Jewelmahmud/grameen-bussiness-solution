const PromotionModel = require('../models/PromotionModel');
const TenantContext = require('../utils/tenantContext');

class PromotionController {
  async list(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await PromotionModel.listPromotions(scope, {
        activeOnly: req.query.active_only === 'true',
        search: req.query.search,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'প্রোমোশন তালিকা লোড করতে ব্যর্থ'); }
  }

  async create(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PromotionModel.createPromotion(scope, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'প্রোমোশন তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'প্রোমোশন তৈরি করতে ব্যর্থ'); }
  }

  async update(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PromotionModel.updatePromotion(scope, req.params.promotionUuid, req.body);
      return res.json({ success: true, data, message: 'প্রোমোশন হালনাগাদ হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'প্রোমোশন হালনাগাদ করতে ব্যর্থ'); }
  }

  async validate(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await PromotionModel.validateCode(scope, req.body || {});
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'প্রোমো কোড যাচাই করতে ব্যর্থ'); }
  }

  async getLoyaltySettings(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await PromotionModel.getLoyaltySettings(scope);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'লয়ালটি সেটিংস লোড করতে ব্যর্থ'); }
  }

  async saveLoyaltySettings(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PromotionModel.saveLoyaltySettings(scope, req.body);
      return res.json({ success: true, data, message: 'লয়ালটি সেটিংস সংরক্ষিত হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'লয়ালটি সেটিংস সংরক্ষণ করতে ব্যর্থ'); }
  }

  async getCustomerLoyalty(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await PromotionModel.getCustomerLoyalty(scope, req.params.customerUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'গ্রাহকের লয়ালটি তথ্য লোড করতে ব্যর্থ'); }
  }

  async earn(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PromotionModel.earnPoints(scope, req.params.customerUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'লয়ালটি পয়েন্ট যোগ হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'পয়েন্ট যোগ করতে ব্যর্থ'); }
  }

  async redeem(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PromotionModel.redeemPoints(scope, req.params.customerUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'লয়ালটি পয়েন্ট রিডিম হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'পয়েন্ট রিডিম করতে ব্যর্থ'); }
  }

  async adjust(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await PromotionModel.adjustPoints(scope, req.params.customerUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'লয়ালটি পয়েন্ট সমন্বয় হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'পয়েন্ট সমন্বয় করতে ব্যর্থ'); }
  }
}

module.exports = new PromotionController();

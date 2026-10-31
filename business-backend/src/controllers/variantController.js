const VariantModel = require('../models/VariantModel');
const TenantContext = require('../utils/tenantContext');

class VariantController {

  async listVariants(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await VariantModel.listVariants(tenantUuid, req.params.productUuid, req.query);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ভেরিয়েন্ট তালিকা লোড ব্যর্থ') }
  }

  async getVariant(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await VariantModel.getVariant(tenantUuid, req.params.productUuid, req.params.variantUuid);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ভেরিয়েন্ট লোড ব্যর্থ') }
  }

  async createVariant(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: true });
      const data = await VariantModel.createVariant(tenantUuid, req.params.productUuid, req.body);
      res.status(201).json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ভেরিয়েন্ট তৈরি ব্যর্থ') }
  }

  async updateVariant(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: true });
      const data = await VariantModel.updateVariant(tenantUuid, req.params.productUuid, req.params.variantUuid, req.body);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ভেরিয়েন্ট আপডেট ব্যর্থ') }
  }

  async deleteVariant(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: true });
      await VariantModel.deleteVariant(tenantUuid, req.params.productUuid, req.params.variantUuid);
      res.json({ success: true, data: null });
    } catch (e) { TenantContext.sendError(res, e, 'ভেরিয়েন্ট মুছে ফেলা ব্যর্থ') }
  }

  async getVariationTemplates(req, res) {
    try {
      const data = await VariantModel.getVariationTemplates(req.query.business_type_uuid);
      res.json({ success: true, data });
    } catch (e) { TenantContext.sendError(res, e, 'ভেরিয়েশন টেমপ্লেট লোড ব্যর্থ') }
  }
}

module.exports = new VariantController();

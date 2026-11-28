const MarketplaceSellerModel = require('../models/MarketplaceSellerModel');
const TenantContext = require('../utils/tenantContext');

function handleErr(res, err) {
  const status = err.statusCode || 500;
  return res.status(status).json({
    success: false,
    message: status < 500 ? err.message : 'মার্কেটপ্লেস সেটিংস প্রক্রিয়া করা যায়নি',
  });
}

class MarketplaceSellerController {
  static async getStatus(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const data = await MarketplaceSellerModel.getBusinessStatus(tenantUuid, businessUuid);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async updateStatus(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const data = await MarketplaceSellerModel.setBusinessMarketplaceEnabled(
        tenantUuid,
        businessUuid,
        req.body.is_marketplace_enabled,
      );
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async listProducts(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const data = await MarketplaceSellerModel.listSellerProducts(tenantUuid, businessUuid, req.query);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async updateProductListing(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const data = await MarketplaceSellerModel.updateProductListing(
        tenantUuid,
        businessUuid,
        req.params.productUuid,
        req.body,
      );
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async bulkUpdate(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const data = await MarketplaceSellerModel.bulkUpdateListings(tenantUuid, businessUuid, req.body);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async listModerationQueue(req, res) {
    try {
      const data = await MarketplaceSellerModel.listModerationQueue(req.query);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async moderateProduct(req, res) {
    try {
      const data = await MarketplaceSellerModel.moderateProduct(req.params.productUuid, req.body);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async getKyc(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const data = await MarketplaceSellerModel.getVendorKyc(tenantUuid, businessUuid);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async submitKyc(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const data = await MarketplaceSellerModel.submitVendorKyc(tenantUuid, businessUuid, req.body);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async listKycQueue(req, res) {
    try {
      const data = await MarketplaceSellerModel.listKycQueue(req.query);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async reviewKyc(req, res) {
    try {
      const data = await MarketplaceSellerModel.reviewVendorKyc(req.params.businessUuid, req.body);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }
}

module.exports = MarketplaceSellerController;

const MarketplaceOrderModel = require('../models/MarketplaceOrderModel');
const TenantContext = require('../utils/tenantContext');

function handleErr(res, err) {
  const status = err.statusCode || 500;
  return res.status(status).json({
    success: false,
    message: status < 500 ? err.message : 'অর্ডার প্রক্রিয়া করা যায়নি',
  });
}

class MarketplaceOrderController {
  static async checkout(req, res) {
    try {
      const buyerUserUuid = req.user?.id || req.user?.userId || req.user?.sub;
      const data = await MarketplaceOrderModel.placeCheckoutOrder(buyerUserUuid, req.body);
      return res.status(201).json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async listBuyerOrders(req, res) {
    try {
      const buyerUserUuid = req.user?.id || req.user?.userId || req.user?.sub;
      const data = await MarketplaceOrderModel.listBuyerOrders(buyerUserUuid, req.query);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async getBuyerOrder(req, res) {
    try {
      const buyerUserUuid = req.user?.id || req.user?.userId || req.user?.sub;
      const data = await MarketplaceOrderModel.getBuyerOrder(buyerUserUuid, req.params.orderUuid);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async listSellerOrders(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const data = await MarketplaceOrderModel.listSellerOrders(tenantUuid, businessUuid, req.query);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async updateSellerFulfillment(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const data = await MarketplaceOrderModel.updateSellerOrderFulfillment(
        tenantUuid,
        businessUuid,
        req.params.orderUuid,
        req.body,
      );
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async getSellerWallet(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const data = await MarketplaceOrderModel.getVendorWallet(tenantUuid, businessUuid);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async requestReturn(req, res) {
    try {
      const buyerUserUuid = req.user?.id || req.user?.userId || req.user?.sub;
      const data = await MarketplaceOrderModel.requestBuyerReturn(buyerUserUuid, req.params.orderUuid, req.body);
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async decideSellerReturn(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const data = await MarketplaceOrderModel.decideSellerReturn(
        tenantUuid,
        businessUuid,
        req.params.orderUuid,
        req.body,
      );
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async getAdminSummary(req, res) {
    try {
      const data = await MarketplaceOrderModel.getAdminSummary();
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }

  static async listDisputes(req, res) {
    try {
      const data = await MarketplaceOrderModel.listDisputes();
      return res.json({ success: true, data });
    } catch (err) {
      return handleErr(res, err);
    }
  }
}

module.exports = MarketplaceOrderController;

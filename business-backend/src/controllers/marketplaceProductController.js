const MarketplaceProductModel = require('../models/MarketplaceProductModel');
const SecurityUtils = require('../utils/security');

/**
 * Marketplace Product Controller
 * Public: browse products by category, search, get one.
 */
class MarketplaceProductController {

  async getProducts(req, res) {
    try {
      const options = {
        slug:                       req.query.category || req.query.slug || null,
        marketplace_category_uuid:  req.query.marketplace_category_uuid || null,
        search:                     req.query.search || null,
        location:                   req.query.location || null,
        min_price:                  req.query.min_price !== undefined && req.query.min_price !== '' ? Number(req.query.min_price) : null,
        max_price:                  req.query.max_price !== undefined && req.query.max_price !== '' ? Number(req.query.max_price) : null,
        sort:                       req.query.sort || null,
        page:                       parseInt(req.query.page  ?? 1,  10),
        limit:                      parseInt(req.query.limit ?? 20, 10),
      };
      const result = await MarketplaceProductModel.getProducts(options);
      return res.json({
        success: true,
        data: result.products,
        pagination: { total: result.total, page: result.page, limit: result.limit },
      });
    } catch (err) {
      console.error('[Marketplace] GetProducts error:', err.message);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async getProduct(req, res) {
    try {
      const { productUuid } = req.params;
      const product = await MarketplaceProductModel.getProduct(productUuid);
      if (!product) return res.status(404).json({ success: false, message: 'Product not found in marketplace' });
      return res.json({ success: true, data: product });
    } catch (err) {
      console.error('[Marketplace] GetProduct error:', err.message);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async getProductsByBusiness(req, res) {
    try {
      const { businessUuid } = req.params;
      if (!SecurityUtils.isValidUUID(businessUuid)) {
        return res.status(400).json({ success: false, message: 'Invalid business UUID' });
      }
      // Public storefront route: only live listings, whatever status is requested.
      // Sellers see their drafts and rejected products through the ERP catalog.
      const options = {
        liveOnly: true,
        page:  parseInt(req.query.page  ?? 1,  10),
        limit: parseInt(req.query.limit ?? 20, 10),
      };
      const products = await MarketplaceProductModel.getProductsByBusiness(businessUuid, options);
      return res.json({ success: true, data: products });
    } catch (err) {
      console.error('[Marketplace] GetProductsByBusiness error:', err.message);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async getReviews(req, res) {
    try {
      const data = await MarketplaceProductModel.listReviews(req.params.productUuid);
      return res.json({ success: true, data });
    } catch (err) {
      const status = err.statusCode || 500;
      return res.status(status).json({ success: false, message: err.message });
    }
  }

  async addReview(req, res) {
    try {
      const userUuid = req.user?.id || req.user?.userId || req.user?.sub;
      const reviewerName = [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ') || req.user?.name || req.body?.reviewer_name;
      const data = await MarketplaceProductModel.addReview(req.params.productUuid, userUuid, {
        ...req.body,
        reviewer_name: reviewerName,
      });
      return res.status(201).json({ success: true, data });
    } catch (err) {
      const status = err.statusCode || 500;
      return res.status(status).json({ success: false, message: err.message });
    }
  }
}

module.exports = new MarketplaceProductController();

const BusinessModel = require('../models/BusinessModel');
const BusinessesModel = require('../models/BusinessesModel');
const TenantContext = require('../utils/tenantContext');
const businessCatalog = require('../../json/bussiness_types_and_units.json');

/**
 * Business Controller - Handles business-related requests
 */
class BusinessController {
  /**
   * Get all business types
   */
  async getBusinessTypes(req, res) {
    try {
      const businessTypes = await BusinessModel.getBusinessTypes();

      return res.json({
        success: true,
        data: businessTypes
      });
    } catch (error) {
      console.error('[Business] Get business types error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'ব্যবসার ধরন লোড করতে ব্যর্থ হয়েছে'
      });
    }
  }

  /**
   * Get hierarchical business catalog from JSON
   * GET /api/v1/business/catalog
   */
  async getBusinessCatalog(req, res) {
    try {
      const categories = businessCatalog.business_categories || [];

      return res.json({
        success: true,
        data: categories
      });
    } catch (error) {
      console.error('[Business] Get business catalog error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'ব্যবসার ধরন ক্যাটালগ লোড করতে ব্যর্থ হয়েছে'
      });
    }
  }

  /**
   * GET /api/v1/business/profile
   * Active business profile (branding, TIN, trade license, contact, hours).
   */
  async getProfile(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const profile = await BusinessesModel.getProfile(scope);
      if (!profile) {
        return res.status(404).json({ success: false, message: 'ব্যবসার তথ্য পাওয়া যায়নি' });
      }
      return res.json({ success: true, data: profile });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ব্যবসার প্রোফাইল লোড করতে ব্যর্থ হয়েছে');
    }
  }

  /**
   * PUT /api/v1/business/profile
   * Owner/admin updates branding & company details of the active business.
   */
  async updateProfile(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const updated = await BusinessesModel.updateProfile(scope, req.body || {});
      if (!updated) {
        return res.status(404).json({ success: false, message: 'ব্যবসার তথ্য পাওয়া যায়নি' });
      }
      return res.json({
        success: true,
        message: 'ব্যবসার প্রোফাইল সংরক্ষণ করা হয়েছে',
        data: updated,
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ব্যবসার প্রোফাইল সংরক্ষণ করতে ব্যর্থ হয়েছে');
    }
  }
}

module.exports = new BusinessController();


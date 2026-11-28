const OwnerSummaryModel = require('../models/OwnerSummaryModel');
const TenantContext = require('../utils/tenantContext');
const Roles = require('../auth/roles');

/**
 * GET /api/v1/business/summary?start_date&end_date - the owner's combined view of all their businesses.
 * Owner only: the business owner (and vendor) of the tenant, or a platform admin. Support and any later
 * member role may not see the whole group.
 */
class OwnerSummaryController {
  async summary(req, res) {
    try {
      if (!Roles.canWriteTenant(req.user)) {
        return res.status(403).json({ success: false, message: 'শুধু মালিক সব ব্যবসার সারসংক্ষেপ দেখতে পারেন' });
      }
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const data = await OwnerSummaryModel.summary(tenantUuid, {
        start: req.query.start_date || undefined,
        end: req.query.end_date || undefined,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'সারসংক্ষেপ লোড করতে ব্যর্থ'); }
  }
}

module.exports = new OwnerSummaryController();

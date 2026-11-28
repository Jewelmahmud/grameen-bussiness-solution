const PosSyncModel = require('../models/PosSyncModel');
const TenantContext = require('../utils/tenantContext');

class PosSyncController {
  async delta(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const includeCustomers = req.query.include_customers !== 'false';
      const data = await PosSyncModel.pullDelta(scope, {
        since: req.query.since || null,
        limit: req.query.limit,
        includeCustomers,
      });
      return res.json({ success: true, data });
    } catch (e) {
      return TenantContext.sendError(res, e, 'পিওএস ডেল্টা সিঙ্ক লোড করতে ব্যর্থ');
    }
  }

  async status(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await PosSyncModel.getSyncStatus(scope, req.user?.id || null);
      return res.json({ success: true, data });
    } catch (e) {
      return TenantContext.sendError(res, e, 'পিওএস সিঙ্ক স্ট্যাটাস লোড করতে ব্যর্থ');
    }
  }
}

module.exports = new PosSyncController();

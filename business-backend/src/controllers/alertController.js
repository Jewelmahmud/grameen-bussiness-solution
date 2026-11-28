const AlertModel = require('../models/AlertModel');
const TenantContext = require('../utils/tenantContext');
const Roles = require('../auth/roles');
const { loadEntitlements } = require('../middleware/entitlements');
const { allowedTypes } = require('../notifications/alertRules');
const { FEATURES } = require('../plans/entitlements');

module.exports = {
  async list(req, res) {
    try {
      const member = await TenantContext.memberOf(req);
      if (!member && !Roles.canReadTenant(req.user)) {
        return res.status(403).json({ success: false, message: 'আপনার এই কাজের অনুমতি নেই' });
      }
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      // Platform admins are not held to a plan (the same rule as the feature gates).
      const features = Roles.isPlatformAdmin(req.user) ? FEATURES : (await loadEntitlements(req)).features;
      const data = await AlertModel.collect(scope, allowedTypes({ member, features }));
      return res.json({ success: true, data });
    } catch (error) {
      return TenantContext.sendError(res, error, 'বিজ্ঞপ্তি লোড করা যায়নি');
    }
  },
};

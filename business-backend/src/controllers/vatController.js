const VatModel = require('../models/VatModel');
const TenantContext = require('../utils/tenantContext');

class VatController {
  async summary(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await VatModel.getVatSummary(scope, {
        start: req.query.start_date,
        end: req.query.end_date,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ভ্যাট সারসংক্ষেপ লোড করতে ব্যর্থ'); }
  }

  async mushak63(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await VatModel.getMushak63(scope, req.params.orderUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'মূসক-৬.৩ লোড করতে ব্যর্থ'); }
  }
}

module.exports = new VatController();

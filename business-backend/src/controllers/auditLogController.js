const AuditLogModel = require('../models/AuditLogModel');
const TenantContext = require('../utils/tenantContext');
const SafeQuery = require('../utils/safeQuery');
const { evaluateDiscountOverride } = require('../auth/approvalRules');

class AuditLogController {
  async list(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const member = await TenantContext.memberOf(req);
      if (member && member.role !== 'manager') {
        return res.status(403).json({ success: false, message: 'শুধুমাত্র মালিক বা ম্যানেজার অডিট লগ দেখতে পারবেন' });
      }
      const data = await AuditLogModel.list(scope, {
        action: req.query.action,
        entityType: req.query.entity_type,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'অডিট লগ লোড করতে ব্যর্থ'); }
  }

  async discountCheck(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const member = await TenantContext.memberOf(req);
      const role = member ? member.role : 'owner';

      const setRes = await SafeQuery.execute(
        `SELECT settings FROM core.tenant_settings WHERE tenant_uuid = $1 LIMIT 1`,
        [scope.tenantUuid],
      );
      const maxPct = Number(setRes.rows[0]?.settings?.max_cashier_discount_pct ?? 5);

      const decision = evaluateDiscountOverride({
        role,
        subtotal: req.body?.subtotal,
        discountAmount: req.body?.discount_amount,
        maxCashierDiscountPct: maxPct,
        overrideReason: req.body?.reason,
        approvedByManager: Boolean(req.body?.approved_by_manager),
      });

      if (!decision.allowed) {
        return res.status(403).json({
          success: false,
          code: decision.code,
          message: decision.message,
          data: decision,
        });
      }

      if (decision.needsAudit) {
        await AuditLogModel.record(null, scope, {
          actorUuid: req.user?.id || null,
          action: 'pos_discount_override',
          entityType: 'pos_sale',
          entityUuid: req.body?.order_uuid || null,
          details: {
            role,
            subtotal: Number(req.body?.subtotal || 0),
            discount_amount: Number(req.body?.discount_amount || 0),
            discount_pct: decision.discountPct,
            reason: req.body?.reason || null,
          },
        });
      }

      return res.json({ success: true, data: decision });
    } catch (e) { return TenantContext.sendError(res, e, 'ছাড় যাচাই করতে ব্যর্থ'); }
  }
}

module.exports = new AuditLogController();

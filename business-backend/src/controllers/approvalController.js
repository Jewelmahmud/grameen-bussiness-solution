const ApprovalModel = require('../models/ApprovalModel');
const TenantContext = require('../utils/tenantContext');
const Roles = require('../auth/roles');
const { actorOf } = require('../approvals/queueRules');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** Only the tenant's own people: owner, platform side, or staff. */
async function context(req, { requireWrite }) {
  const member = await TenantContext.memberOf(req);
  if (!member && !Roles.canReadTenant(req.user)) throw fail(403, 'আপনার এই কাজের অনুমতি নেই');
  const scope = await TenantContext.resolveScope(req, { requireWrite });
  return { scope, actor: actorOf(req) };
}

const handle = (work, message) => async (req, res) => {
  try {
    res.json({ success: true, data: await work(req) });
  } catch (e) { TenantContext.sendError(res, e, message); }
};

module.exports = {
  /** Staff see their own requests; a manager, who may be an approver, sees the business's. */
  listRequests: handle(async (req) => {
    const { scope, actor } = await context(req, { requireWrite: false });
    const requestedBy = actor && actor.role !== 'manager' ? actor.userId : null;
    return ApprovalModel.list(scope, req.query, { requestedBy });
  }, 'অনুমোদনের তালিকা লোড ব্যর্থ'),

  listRules: handle(async (req) => {
    const { scope } = await context(req, { requireWrite: false });
    return ApprovalModel.listRules(scope);
  }, 'অনুমোদনের নিয়ম লোড ব্যর্থ'),

  saveRule: handle(async (req) => {
    const { scope, actor } = await context(req, { requireWrite: true });
    if (actor) throw fail(403, 'নিয়ম শুধু মালিক বদলাতে পারেন');
    return ApprovalModel.saveRule(scope, req.params.kind, req.body, req.user.id);
  }, 'অনুমোদনের নিয়ম সংরক্ষণ ব্যর্থ'),

  decide: (decision) => handle(async (req) => {
    const { scope, actor } = await context(req, { requireWrite: true });
    return ApprovalModel.decide(scope, req.params.approvalUuid, decision, req.body, { userId: req.user.id, actor });
  }, 'সিদ্ধান্ত সংরক্ষণ ব্যর্থ'),
};

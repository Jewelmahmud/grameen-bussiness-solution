/**
 * Pure rules for the approval queue (design 2026-11-28 §5). No database.
 *
 * An "actor" is a staff member: { userId, role, businessUuid }. Owners and platform admins have no
 * actor (null): they never need approval and may always decide.
 */
const KINDS = Object.freeze(['purchase_order', 'stock_adjustment', 'expense', 'supplier_payment']);
const MAX_THRESHOLD = 999999999999;

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const flag = (value) => value === true || value === 'true';

function assertKind(kind) {
  if (!KINDS.includes(kind)) throw fail(400, 'অনুমোদনের ধরন সঠিক নয় (kind)');
  return kind;
}

/** The settings of one rule, cleaned. Anything not given is off / zero. */
function planRule(kind, body = {}) {
  assertKind(kind);
  const raw = body.threshold === undefined || body.threshold === '' || body.threshold === null ? 0 : Number(body.threshold);
  if (!Number.isFinite(raw) || raw < 0 || raw > MAX_THRESHOLD) throw fail(400, 'টাকার সীমা সঠিক নয় (threshold)');
  return {
    kind,
    enabled: flag(body.enabled),
    threshold: Math.round(raw * 100) / 100,
    managerCanApprove: flag(body.manager_can_approve),
  };
}

/** Staff at or above the threshold of a switched-on rule are queued. */
function needsApproval(rule, actor, amount) {
  return Boolean(actor && rule && rule.enabled && Number(amount) >= Number(rule.threshold));
}

/** Throws 403 unless this person may approve or reject this request. */
function assertMayDecide(rule, actor, request, userId) {
  if (request.requested_by_uuid && request.requested_by_uuid === userId) {
    throw fail(403, 'নিজের অনুরোধে নিজে সিদ্ধান্ত দেওয়া যায় না');
  }
  if (!actor) return;
  const managerAllowed = actor.role === 'manager' && Boolean(rule && rule.manager_can_approve);
  const otherBusiness = actor.businessUuid && request.business_uuid && actor.businessUuid !== request.business_uuid;
  if (!managerAllowed || otherBusiness) throw fail(403, 'এই অনুরোধে সিদ্ধান্ত দেওয়ার অনুমতি আপনার নেই');
}

/** The staff actor of a request whose tenant has been resolved, or null for the owner. */
function actorOf(req) {
  const { member } = req;
  if (!member) return null;
  return { userId: req.user.id, role: member.role, businessUuid: member.business_uuid || null };
}

/** Extra model arguments for a staff request: [] for the owner, [{ actor }] for staff. */
function staffOptions(req) {
  const actor = actorOf(req);
  return actor ? [{ actor }] : [];
}

module.exports = { KINDS, assertKind, planRule, needsApproval, assertMayDecide, actorOf, staffOptions };

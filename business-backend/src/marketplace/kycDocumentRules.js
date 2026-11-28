/**
 * What may happen to a shop's verification files. The point: whatever an admin once verified stays on
 * record, whatever the vendor does afterwards.
 */
const KINDS = Object.freeze(['nid_front', 'nid_back', 'trade_licence', 'tin', 'other']);
const MAX_OTHER = 5;
const LOCKED = Object.freeze(['verified', 'suspended']);

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const assertKind = (kind) => {
  if (!KINDS.includes(kind)) throw fail(400, 'কোন ধরনের ফাইল তা সঠিক নয়');
};

/** True when a file leaving the current set must be kept for the record. */
const mustKeep = (status, document) => LOCKED.includes(status) || Boolean(document.verified_at);

/**
 * A new upload. `current` is the shop's current files. A named kind replaces the file of that kind;
 * "other" files add up to MAX_OTHER. A verified shop goes back to review.
 */
function planUpload({ kind, status, current = [] }) {
  assertKind(kind);
  if (kind === 'other' && current.filter((d) => d.kind === 'other').length >= MAX_OTHER) {
    throw fail(400, 'অন্যান্য ধরনের সর্বোচ্চ ৫টি ফাইল দেওয়া যায়');
  }
  const replaced = kind === 'other' ? [] : current.filter((d) => d.kind === kind);
  const ids = (list) => list.map((d) => d.document_uuid);
  return {
    keep: ids(replaced.filter((d) => mustKeep(status, d))),
    discard: ids(replaced.filter((d) => !mustKeep(status, d))),
    nextStatus: status === 'verified' ? 'pending_verification' : null,
  };
}

/** 'keep' hides the file from the vendor; 'discard' erases it. */
function planDelete({ status, document }) {
  if (LOCKED.includes(status)) throw fail(409, 'যাচাই করা বা স্থগিত দোকানের ফাইল মুছে ফেলা যায় না');
  return document.verified_at ? 'keep' : 'discard';
}

module.exports = { KINDS, MAX_OTHER, assertKind, planUpload, planDelete };

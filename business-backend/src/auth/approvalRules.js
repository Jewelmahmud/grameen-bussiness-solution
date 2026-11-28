const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

const PRIVILEGED_ROLES = new Set(['owner', 'platform_admin', 'grameen_business_tenant', 'manager']);

/**
 * Evaluate whether the current user/member role may grant the requested POS discount.
 * Cashiers/staff above `maxCashierDiscountPct` require manager approval or documented override.
 */
function evaluateDiscountOverride({
  role = 'owner',
  subtotal = 0,
  discountAmount = 0,
  maxCashierDiscountPct = 5,
  overrideReason = '',
  approvedByManager = false,
} = {}) {
  const sub = round2(subtotal);
  const disc = round2(discountAmount);
  const pct = sub > 0 ? round2((disc / sub) * 100) : 0;
  const limitPct = Math.max(0, Math.min(100, Number(maxCashierDiscountPct ?? 5)));
  const normalizedRole = role ? String(role).toLowerCase() : 'owner';

  if (disc <= 0 || pct <= limitPct) {
    return { allowed: true, needsAudit: false, discountPct: pct, limitPct };
  }

  if (PRIVILEGED_ROLES.has(normalizedRole)) {
    return { allowed: true, needsAudit: true, discountPct: pct, limitPct };
  }

  const cleanReason = String(overrideReason || '').trim();
  if (approvedByManager && cleanReason) {
    return { allowed: true, needsAudit: true, discountPct: pct, limitPct };
  }

  return {
    allowed: false,
    needsAudit: true,
    code: 'DISCOUNT_OVERRIDE_REQUIRED',
    discountPct: pct,
    limitPct,
    message: `ক্যাশিয়ার সর্বোচ্চ ${limitPct}% ছাড় দিতে পারেন (চেষ্টা করা হয়েছে ${pct}%)। অনুমোদন প্রয়োজন।`,
  };
}

module.exports = { evaluateDiscountOverride, round2 };

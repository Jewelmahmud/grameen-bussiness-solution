const TRIAL_DAYS = 14;
const GRACE_DAYS = 7;
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Current YYYY-MM-DD calendar date in Asia/Dhaka (UTC+6). */
function todayInDhaka(now = new Date()) {
  const shifted = new Date(now.getTime() + DHAKA_OFFSET_MS);
  return shifted.toISOString().slice(0, 10);
}

/** Normalize a DB date/timestamp or string into YYYY-MM-DD (or null). */
function toDateString(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  const str = String(value).trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(str);
  return match ? match[1] : null;
}

function parseUtcDate(dateStr) {
  const normalized = toDateString(dateStr);
  if (!normalized) return null;
  const [y, m, d] = normalized.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcDate(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(dateStr, days) {
  const base = parseUtcDate(dateStr);
  if (!base) return null;
  base.setUTCDate(base.getUTCDate() + Number(days || 0));
  return formatUtcDate(base);
}

/** Calendar month/year addition matching PostgreSQL `DATE + interval '1 month'|'1 year'`. */
function addPeriod(dateStr, period = 'monthly') {
  const base = parseUtcDate(dateStr);
  if (!base) return null;
  const y = base.getUTCFullYear();
  const m = base.getUTCMonth();
  const d = base.getUTCDate();
  const targetMonth = period === 'annual' ? m + 12 : m + 1;
  const lastDayOfTargetMonth = new Date(Date.UTC(y, targetMonth + 1, 0)).getUTCDate();
  return formatUtcDate(new Date(Date.UTC(y, targetMonth, Math.min(d, lastDayOfTargetMonth))));
}

function diffDays(fromStr, toStr) {
  const from = parseUtcDate(fromStr);
  const to = parseUtcDate(toStr);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

/**
 * Derives live lifecycle state (`legacy`, `free`, `trial`, `active`, `grace`, `expired`,
 * `suspended`, `cancelled`), access flag, and countdowns for a tenant.
 */
function evaluateSubscriptionState({
  planCode = null,
  planAmount = 0,
  status = 'active',
  subscriptionEndDate = null,
  trialEndsAt = null,
  trialUsedAt = null,
  graceEndsAt = null,
  today = todayInDhaka(),
} = {}) {
  if (!planCode) {
    return {
      state: 'legacy',
      hasPaidAccess: true,
      trialEligible: false,
      daysLeft: null,
      graceDaysLeft: 0,
      graceEndsAt: null,
      trialEndsAt: null,
      endDate: null,
    };
  }

  const endDate = toDateString(subscriptionEndDate);
  const trialEnd = toDateString(trialEndsAt);
  const explicitGraceEnd = toDateString(graceEndsAt);

  if (!(Number(planAmount) > 0)) {
    return {
      state: 'free',
      hasPaidAccess: false,
      trialEligible: !trialUsedAt,
      daysLeft: null,
      graceDaysLeft: 0,
      graceEndsAt: null,
      trialEndsAt: trialEnd,
      endDate,
    };
  }

  const effectiveGraceEnd = explicitGraceEnd || (endDate ? addDays(endDate, GRACE_DAYS) : null);

  if (status === 'suspended' || status === 'cancelled') {
    return {
      state: status,
      hasPaidAccess: false,
      trialEligible: false,
      daysLeft: 0,
      graceDaysLeft: 0,
      graceEndsAt: effectiveGraceEnd,
      trialEndsAt: trialEnd,
      endDate,
    };
  }

  if (status === 'trial') {
    const cutoff = trialEnd || endDate;
    const remaining = cutoff ? diffDays(today, cutoff) : 0;
    if (remaining >= 0) {
      return {
        state: 'trial',
        hasPaidAccess: true,
        trialEligible: false,
        daysLeft: remaining,
        graceDaysLeft: 0,
        graceEndsAt: null,
        trialEndsAt: cutoff,
        endDate,
      };
    }
    return {
      state: 'expired',
      hasPaidAccess: false,
      trialEligible: false,
      daysLeft: 0,
      graceDaysLeft: 0,
      graceEndsAt: null,
      trialEndsAt: cutoff,
      endDate,
    };
  }

  if (status === 'expired') {
    return {
      state: 'expired',
      hasPaidAccess: false,
      trialEligible: false,
      daysLeft: 0,
      graceDaysLeft: 0,
      graceEndsAt: effectiveGraceEnd,
      trialEndsAt: trialEnd,
      endDate,
    };
  }

  if (!endDate) {
    return {
      state: 'active',
      hasPaidAccess: true,
      trialEligible: false,
      daysLeft: null,
      graceDaysLeft: 0,
      graceEndsAt: null,
      trialEndsAt: trialEnd,
      endDate: null,
    };
  }

  const remaining = diffDays(today, endDate);
  if (remaining >= 0) {
    return {
      state: 'active',
      hasPaidAccess: true,
      trialEligible: false,
      daysLeft: remaining,
      graceDaysLeft: 0,
      graceEndsAt: effectiveGraceEnd,
      trialEndsAt: trialEnd,
      endDate,
    };
  }

  const graceRemaining = effectiveGraceEnd ? diffDays(today, effectiveGraceEnd) : -1;
  if (graceRemaining >= 0) {
    return {
      state: 'grace',
      hasPaidAccess: true,
      trialEligible: false,
      daysLeft: 0,
      graceDaysLeft: graceRemaining,
      graceEndsAt: effectiveGraceEnd,
      trialEndsAt: trialEnd,
      endDate,
    };
  }

  return {
    state: 'expired',
    hasPaidAccess: false,
    trialEligible: false,
    daysLeft: 0,
    graceDaysLeft: 0,
    graceEndsAt: effectiveGraceEnd,
    trialEndsAt: trialEnd,
    endDate,
  };
}

/**
 * Prorated unused-days credit for switching away from an active paid plan.
 * Free, legacy, trial, grace, and expired subscriptions hold 0 credit.
 */
function computeUnusedCredit({
  currentPlan = null,
  currentPeriod = 'monthly',
  status = 'active',
  subscriptionEndDate = null,
  today = todayInDhaka(),
} = {}) {
  if (!currentPlan || !(Number(currentPlan.subscription_amount) > 0)) {
    return { remainingDays: 0, creditAmount: 0 };
  }
  if (status !== 'active') {
    return { remainingDays: 0, creditAmount: 0 };
  }
  const endDate = toDateString(subscriptionEndDate);
  if (!endDate) {
    return { remainingDays: 0, creditAmount: 0 };
  }
  const remainingDays = Math.max(0, diffDays(today, endDate));
  if (remainingDays <= 0) {
    return { remainingDays: 0, creditAmount: 0 };
  }
  const isAnnual = currentPeriod === 'annual';
  const periodDays = isAnnual ? 365 : 30;
  const planPrice = isAnnual
    ? Number(currentPlan.annual_amount || Number(currentPlan.subscription_amount) * 12) || 0
    : Number(currentPlan.subscription_amount) || 0;
  const creditAmount = Number(((planPrice * remainingDays) / periodDays).toFixed(2));
  return { remainingDays, creditAmount };
}

/**
 * Computes price, unused-days credit, net payable, action, and new dates
 * when switching or renewing a subscription plan.
 */
function planSwitchQuote({
  currentTenant = null,
  currentPlan = null,
  targetPlan,
  targetPeriod = 'monthly',
  today = todayInDhaka(),
} = {}) {
  if (!targetPlan) throw new Error('targetPlan is required');
  const period = targetPeriod === 'annual' ? 'annual' : 'monthly';
  const targetIsFree = !(Number(targetPlan.subscription_amount) > 0);
  const targetPrice = targetIsFree
    ? 0
    : Number(period === 'annual' ? (targetPlan.annual_amount || 0) : targetPlan.subscription_amount) || 0;

  const currentCode = currentTenant?.plan_code || currentPlan?.code || null;
  const currentPeriod = currentTenant?.billing_period || 'monthly';
  const currentStatus = currentTenant?.subscription_status || 'active';
  const currentEndDate = toDateString(currentTenant?.subscription_end_date);
  const currentIsPaid = Boolean(currentPlan && Number(currentPlan.subscription_amount) > 0);
  const remainingDays = currentEndDate ? Math.max(0, diffDays(today, currentEndDate)) : 0;

  if (targetIsFree) {
    return {
      action: 'downgrade',
      planCode: targetPlan.code,
      period,
      originalAmount: 0,
      creditAmount: 0,
      netPayable: 0,
      remainingDays,
      instantSwitch: true,
      newStartDate: today,
      newEndDate: null,
    };
  }

  const sameActivePlanPeriod =
    currentIsPaid
    && currentCode === targetPlan.code
    && currentPeriod === period
    && currentStatus === 'active'
    && currentEndDate
    && diffDays(today, currentEndDate) >= 0;

  if (sameActivePlanPeriod) {
    return {
      action: 'renew',
      planCode: targetPlan.code,
      period,
      originalAmount: targetPrice,
      creditAmount: 0,
      netPayable: targetPrice,
      remainingDays,
      instantSwitch: false,
      newStartDate: currentEndDate,
      newEndDate: addPeriod(currentEndDate, period),
    };
  }

  const { creditAmount: rawCredit } = computeUnusedCredit({
    currentPlan,
    currentPeriod,
    status: currentStatus,
    subscriptionEndDate: currentEndDate,
    today,
  });

  const hasActivePaidSource =
    currentIsPaid
    && currentStatus === 'active'
    && (!currentEndDate || diffDays(today, currentEndDate) >= 0);

  let action = 'activate';
  if (hasActivePaidSource) {
    const currentMonthly = Number(currentPlan.subscription_amount) || 0;
    const targetMonthly = Number(targetPlan.subscription_amount) || 0;
    action = targetMonthly < currentMonthly ? 'downgrade' : 'upgrade';
  }

  const creditAmount = Number(Math.min(targetPrice, rawCredit).toFixed(2));
  const netPayable = Number(Math.max(0, targetPrice - creditAmount).toFixed(2));

  return {
    action,
    planCode: targetPlan.code,
    period,
    originalAmount: targetPrice,
    creditAmount,
    netPayable,
    remainingDays,
    instantSwitch: netPayable === 0,
    newStartDate: today,
    newEndDate: addPeriod(today, period),
  };
}

module.exports = {
  TRIAL_DAYS,
  GRACE_DAYS,
  todayInDhaka,
  toDateString,
  addDays,
  addPeriod,
  diffDays,
  evaluateSubscriptionState,
  computeUnusedCredit,
  planSwitchQuote,
};

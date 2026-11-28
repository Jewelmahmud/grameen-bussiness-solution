const {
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
} = require('../src/billing/billingRules');

const DOKANDAR = {
  code: 'dokandar',
  subscription_amount: '499.00',
  annual_amount: '4990.00',
};
const BYABSHAYI = {
  code: 'byabshayi',
  subscription_amount: '1199.00',
  annual_amount: '11990.00',
};
const ENTERPRISE = {
  code: 'enterprise',
  subscription_amount: '2999.00',
  annual_amount: '29990.00',
};
const FREE = {
  code: 'vendor_free',
  subscription_amount: '0',
  annual_amount: '0',
};

describe('billingRules — date helpers (Asia/Dhaka UTC+6)', () => {
  test('todayInDhaka shifts UTC timestamps forward by 6 hours', () => {
    expect(todayInDhaka(new Date('2026-11-25T17:59:59Z'))).toBe('2026-11-25');
    expect(todayInDhaka(new Date('2026-11-25T18:00:00Z'))).toBe('2026-11-26');
    expect(todayInDhaka(new Date('2026-11-25T18:30:00Z'))).toBe('2026-11-26');
  });

  test('toDateString normalizes YYYY-MM-DD and Date instances', () => {
    expect(toDateString('2026-11-25')).toBe('2026-11-25');
    expect(toDateString('2026-11-25T00:00:00.000Z')).toBe('2026-11-25');
    expect(toDateString(null)).toBeNull();
  });

  test('addDays, addPeriod and diffDays work with exact calendar math', () => {
    expect(addDays('2026-11-25', 14)).toBe('2026-12-09');
    expect(addPeriod('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(addPeriod('2026-11-25', 'annual')).toBe('2027-11-25');
    expect(diffDays('2026-11-25', '2026-12-10')).toBe(15);
    expect(diffDays('2026-12-10', '2026-11-25')).toBe(-15);
  });
});

describe('billingRules — evaluateSubscriptionState', () => {
  const today = '2026-11-25';

  test('legacy tenant (no planCode) keeps full paid access and cannot start trial', () => {
    expect(evaluateSubscriptionState({ planCode: null, today })).toEqual({
      state: 'legacy',
      hasPaidAccess: true,
      trialEligible: false,
      daysLeft: null,
      graceDaysLeft: 0,
      graceEndsAt: null,
      trialEndsAt: null,
      endDate: null,
    });
  });

  test('free vendor without prior trial has trialEligible: true', () => {
    const res = evaluateSubscriptionState({
      planCode: 'vendor_free',
      planAmount: 0,
      status: 'active',
      trialUsedAt: null,
      today,
    });
    expect(res).toMatchObject({
      state: 'free',
      hasPaidAccess: false,
      trialEligible: true,
    });
  });

  test('free vendor with trialUsedAt set has trialEligible: false', () => {
    const res = evaluateSubscriptionState({
      planCode: 'vendor_free',
      planAmount: 0,
      status: 'active',
      trialUsedAt: '2026-10-01T10:00:00Z',
      today,
    });
    expect(res).toMatchObject({
      state: 'free',
      hasPaidAccess: false,
      trialEligible: false,
    });
  });

  test('active paid subscription reports remaining days', () => {
    const res = evaluateSubscriptionState({
      planCode: 'dokandar',
      planAmount: 499,
      status: 'active',
      subscriptionEndDate: '2026-12-10',
      today,
    });
    expect(res).toMatchObject({
      state: 'active',
      hasPaidAccess: true,
      trialEligible: false,
      daysLeft: 15,
      graceDaysLeft: 0,
      graceEndsAt: '2026-12-17',
    });
  });

  test('paid subscription within 7-day grace retains access and counts graceDaysLeft', () => {
    const res = evaluateSubscriptionState({
      planCode: 'dokandar',
      planAmount: 499,
      status: 'active',
      subscriptionEndDate: '2026-11-20',
      graceEndsAt: '2026-11-27',
      today,
    });
    expect(res).toMatchObject({
      state: 'grace',
      hasPaidAccess: true,
      daysLeft: 0,
      graceDaysLeft: 2,
      graceEndsAt: '2026-11-27',
    });
  });

  test('paid subscription past grace period is expired with no paid access', () => {
    const res = evaluateSubscriptionState({
      planCode: 'dokandar',
      planAmount: 499,
      status: 'active',
      subscriptionEndDate: '2026-11-10',
      graceEndsAt: '2026-11-17',
      today,
    });
    expect(res).toMatchObject({
      state: 'expired',
      hasPaidAccess: false,
      daysLeft: 0,
      graceDaysLeft: 0,
    });
  });

  test('active trial allows paid access and marks trialEligible false', () => {
    const res = evaluateSubscriptionState({
      planCode: 'byabshayi',
      planAmount: 1199,
      status: 'trial',
      trialEndsAt: '2026-12-02',
      subscriptionEndDate: '2026-12-02',
      trialUsedAt: '2026-11-18T00:00:00Z',
      today,
    });
    expect(res).toMatchObject({
      state: 'trial',
      hasPaidAccess: true,
      trialEligible: false,
      daysLeft: 7,
      graceDaysLeft: 0,
    });
  });

  test('expired trial has no grace period and drops paid access', () => {
    const res = evaluateSubscriptionState({
      planCode: 'byabshayi',
      planAmount: 1199,
      status: 'trial',
      trialEndsAt: '2026-11-24',
      subscriptionEndDate: '2026-11-24',
      trialUsedAt: '2026-11-10T00:00:00Z',
      today,
    });
    expect(res).toMatchObject({
      state: 'expired',
      hasPaidAccess: false,
      daysLeft: 0,
      graceDaysLeft: 0,
    });
  });

  test('suspended or cancelled subscription denies paid access even before end date', () => {
    expect(evaluateSubscriptionState({
      planCode: 'dokandar',
      planAmount: 499,
      status: 'suspended',
      subscriptionEndDate: '2026-12-10',
      today,
    }).hasPaidAccess).toBe(false);
    expect(evaluateSubscriptionState({
      planCode: 'dokandar',
      planAmount: 499,
      status: 'cancelled',
      subscriptionEndDate: '2026-12-10',
      today,
    }).hasPaidAccess).toBe(false);
  });

  test('exports expected constants', () => {
    expect(TRIAL_DAYS).toBe(14);
    expect(GRACE_DAYS).toBe(7);
  });
});

describe('billingRules — computeUnusedCredit', () => {
  const today = '2026-11-25';

  test('calculates prorated credit for active monthly plan', () => {
    const res = computeUnusedCredit({
      currentPlan: DOKANDAR,
      currentPeriod: 'monthly',
      status: 'active',
      subscriptionEndDate: '2026-12-10', // 15 days left
      today,
    });
    expect(res).toEqual({
      remainingDays: 15,
      creditAmount: 249.5,
    });
  });

  test('calculates prorated credit for active annual plan using 365 days', () => {
    const res = computeUnusedCredit({
      currentPlan: DOKANDAR,
      currentPeriod: 'annual',
      status: 'active',
      subscriptionEndDate: '2027-05-26', // 182 days left
      today,
    });
    expect(res).toEqual({
      remainingDays: 182,
      creditAmount: Number(((4990 * 182) / 365).toFixed(2)),
    });
  });

  test('returns 0 credit for free, legacy, trial, grace, or expired plans', () => {
    expect(computeUnusedCredit({ currentPlan: FREE, status: 'active', subscriptionEndDate: '2026-12-10', today }).creditAmount).toBe(0);
    expect(computeUnusedCredit({ currentPlan: null, status: 'active', subscriptionEndDate: '2026-12-10', today }).creditAmount).toBe(0);
    expect(computeUnusedCredit({ currentPlan: DOKANDAR, status: 'trial', subscriptionEndDate: '2026-12-05', today }).creditAmount).toBe(0);
    expect(computeUnusedCredit({ currentPlan: DOKANDAR, status: 'active', subscriptionEndDate: '2026-11-24', today }).creditAmount).toBe(0);
  });
});

describe('billingRules — planSwitchQuote', () => {
  const today = '2026-11-25';

  test('same plan & same active period renews and extends end date cleanly', () => {
    const quote = planSwitchQuote({
      currentTenant: {
        plan_code: 'dokandar',
        billing_period: 'monthly',
        subscription_status: 'active',
        subscription_end_date: '2026-12-10',
      },
      currentPlan: DOKANDAR,
      targetPlan: DOKANDAR,
      targetPeriod: 'monthly',
      today,
    });
    expect(quote).toEqual({
      action: 'renew',
      planCode: 'dokandar',
      period: 'monthly',
      originalAmount: 499,
      creditAmount: 0,
      netPayable: 499,
      remainingDays: 15,
      instantSwitch: false,
      newStartDate: '2026-12-10',
      newEndDate: '2027-01-10',
    });
  });

  test('upgrading from active dokandar to byabshayi subtracts unused-days credit', () => {
    const quote = planSwitchQuote({
      currentTenant: {
        plan_code: 'dokandar',
        billing_period: 'monthly',
        subscription_status: 'active',
        subscription_end_date: '2026-12-10',
      },
      currentPlan: DOKANDAR,
      targetPlan: BYABSHAYI,
      targetPeriod: 'monthly',
      today,
    });
    expect(quote).toEqual({
      action: 'upgrade',
      planCode: 'byabshayi',
      period: 'monthly',
      originalAmount: 1199,
      creditAmount: 249.5,
      netPayable: 949.5,
      remainingDays: 15,
      instantSwitch: false,
      newStartDate: '2026-11-25',
      newEndDate: '2026-12-25',
    });
  });

  test('downgrading where unused credit exceeds new price caps credit and allows instant switch', () => {
    const quote = planSwitchQuote({
      currentTenant: {
        plan_code: 'enterprise',
        billing_period: 'annual',
        subscription_status: 'active',
        subscription_end_date: '2027-05-26', // 182 days left -> huge credit
      },
      currentPlan: ENTERPRISE,
      targetPlan: DOKANDAR,
      targetPeriod: 'monthly',
      today,
    });
    expect(quote).toEqual({
      action: 'downgrade',
      planCode: 'dokandar',
      period: 'monthly',
      originalAmount: 499,
      creditAmount: 499,
      netPayable: 0,
      remainingDays: 182,
      instantSwitch: true,
      newStartDate: '2026-11-25',
      newEndDate: '2026-12-25',
    });
  });

  test('switching from free or trial to paid plan gives action: activate with 0 credit', () => {
    const quote = planSwitchQuote({
      currentTenant: {
        plan_code: 'vendor_free',
        billing_period: 'monthly',
        subscription_status: 'active',
      },
      currentPlan: FREE,
      targetPlan: DOKANDAR,
      targetPeriod: 'monthly',
      today,
    });
    expect(quote).toMatchObject({
      action: 'activate',
      originalAmount: 499,
      creditAmount: 0,
      netPayable: 499,
      instantSwitch: false,
      newStartDate: '2026-11-25',
      newEndDate: '2026-12-25',
    });
  });

  test('switching from paid plan to free plan is an instant downgrade with 0 payable', () => {
    const quote = planSwitchQuote({
      currentTenant: {
        plan_code: 'dokandar',
        billing_period: 'monthly',
        subscription_status: 'active',
        subscription_end_date: '2026-12-10',
      },
      currentPlan: DOKANDAR,
      targetPlan: FREE,
      targetPeriod: 'monthly',
      today,
    });
    expect(quote).toEqual({
      action: 'downgrade',
      planCode: 'vendor_free',
      period: 'monthly',
      originalAmount: 0,
      creditAmount: 0,
      netPayable: 0,
      remainingDays: 15,
      instantSwitch: true,
      newStartDate: '2026-11-25',
      newEndDate: null,
    });
  });
});

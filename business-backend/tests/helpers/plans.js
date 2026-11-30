/** A tenant plan row that holds every feature and no limit, for tests that are not about plans. */
const { FEATURES } = require('../../src/plans/entitlements');

const FULL_PLAN = Object.freeze({
  code: 'enterprise',
  subscription_amount: '2999',
  subscription_status: 'active',
  subscription_end_date: '2999-12-31',
  features: [...FEATURES],
  limits: {},
});

module.exports = { FULL_PLAN };

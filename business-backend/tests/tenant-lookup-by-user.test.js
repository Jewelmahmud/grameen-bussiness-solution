/**
 * All vendors share one GiLab company (Grameen Bazaar). Looking a tenant up "by company" therefore
 * returns SOME OTHER vendor's tenant. Found in the 2026-11-20 onboarding browser check: a brand-new
 * vendor's login returned the first vendor's tenant. A tenant is only ever found by the user's own id.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));
jest.mock('../src/utils/safeQuery', () => ({ execute: jest.fn(), transaction: jest.fn() }));

const SafeQuery = require('../src/utils/safeQuery');
const BusinessModel = require('../src/models/BusinessModel');
const AuthMiddleware = require('../src/middleware/authMiddleware');
const { USER_A } = require('./helpers/auth');

const COMPANY = '11111111-2222-4333-8444-0000000000cc';
const OTHER_TENANT = '11111111-2222-4333-8444-0000000000ee';

// The database: one tenant in the company, owned by someone else; nothing for USER_A.
const answer = (sql) => {
  if (/company_id = \$1/.test(sql)) return { rows: [{ tenant_uuid: OTHER_TENANT, company_id: COMPANY }] };
  return { rows: [] };
};

beforeEach(() => {
  AuthMiddleware.clearCaches();
  SafeQuery.execute.mockReset();
  SafeQuery.execute.mockImplementation(async (sql) => answer(sql));
});
afterEach(() => jest.restoreAllMocks());

it("login: a user without a tenant gets none, not another vendor's", async () => {
  const details = await BusinessModel.getTenantDetails(COMPANY, USER_A);
  expect(details).toBeNull();
});

// The old /business/setup API, which also looked tenants up by company, was removed (see business-setup-auth.test.js).

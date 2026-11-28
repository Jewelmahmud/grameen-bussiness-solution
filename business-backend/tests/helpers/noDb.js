/**
 * Replacement for src/config/database in unit/API tests so no test can ever
 * reach a real database. Use: jest.mock('../src/config/database', () => require('./helpers/noDb'));
 */
const fail = () => Promise.reject(new Error('Database access is disabled in tests'));
module.exports = {
  query: jest.fn(fail),
  connect: jest.fn(fail),
  on: jest.fn(),
  end: jest.fn(() => Promise.resolve()),
};

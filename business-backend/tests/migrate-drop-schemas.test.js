jest.mock('../src/config/database', () => require('./helpers/noDb'));
jest.mock('dotenv', () => ({ config: jest.fn() }));

const pool = require('../src/config/database');
const { dropDomainSchemas } = require('../src/database/migrate');

describe('dropDomainSchemas (forced reset)', () => {
  it('also drops the daraz schema, so a re-run migration recreates its tables and foreign keys', async () => {
    const client = { query: jest.fn(() => Promise.resolve()), release: jest.fn() };
    pool.connect.mockImplementationOnce(() => Promise.resolve(client));
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});

    await dropDomainSchemas();

    expect(client.query).toHaveBeenCalledWith('DROP SCHEMA IF EXISTS daraz CASCADE');
    expect(client.release).toHaveBeenCalled();
    log.mockRestore();
  });
});

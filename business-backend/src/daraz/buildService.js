/** Wires the Daraz connection service to its real dependencies. Shared by the API and the worker. */
const { loadDarazConfig } = require('./config');
const { createDarazClient } = require('./client');
const { createConnectionService } = require('./connectionService');
const DarazConnectionModel = require('../models/DarazConnectionModel');
const DarazApiLogModel = require('../models/DarazApiLogModel');
const SafeQuery = require('../utils/safeQuery');
const auditLog = require('../utils/auditLog');

/** `jobs` is the job queue; only the token refresh scan needs it. The config holds secrets: never log it. */
function buildDarazService({ env = process.env, jobs } = {}) {
  const config = loadDarazConfig(env);
  const client = createDarazClient({ config, logCall: DarazApiLogModel.record });
  const service = createConnectionService({
    config,
    client,
    model: DarazConnectionModel,
    jobs,
    transaction: SafeQuery.transaction,
    audit: auditLog,
  });
  return { config, service };
}

module.exports = { buildDarazService };

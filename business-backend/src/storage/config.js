/** Checked at startup, so a server with half a storage setup never takes an upload. */
const DRIVERS = ['local', 'r2'];
const SERVER_ENVS = ['staging', 'production'];
const R2_SETTINGS = [
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_PUBLIC_BUCKET',
  'R2_PRIVATE_BUCKET',
  'R2_PUBLIC_BASE_URL',
];

const driverOf = (env) => String(env.STORAGE_DRIVER || 'local').trim().toLowerCase();

function assertStorageConfig(env = process.env) {
  const driver = driverOf(env);
  if (!DRIVERS.includes(driver)) {
    throw new Error(`STORAGE_DRIVER must be one of: ${DRIVERS.join(', ')}`);
  }
  if (SERVER_ENVS.includes(env.NODE_ENV) && driver !== 'r2') {
    throw new Error(`STORAGE_DRIVER must be r2 when NODE_ENV=${env.NODE_ENV}`);
  }
  if (driver !== 'r2') return;
  const missing = R2_SETTINGS.filter((name) => !String(env[name] || '').trim());
  if (missing.length) throw new Error(`Missing storage settings: ${missing.join(', ')}`);
  // The public bucket is open to anyone with a link, so documents must never share it.
  if (env.R2_PUBLIC_BUCKET.trim() === env.R2_PRIVATE_BUCKET.trim()) {
    throw new Error('R2_PUBLIC_BUCKET and R2_PRIVATE_BUCKET must be two different buckets');
  }
}

module.exports = { assertStorageConfig, driverOf };

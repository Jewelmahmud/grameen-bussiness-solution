/**
 * The one place the app keeps uploaded files. Callers say whether an object is public or private; which
 * driver holds it comes from STORAGE_DRIVER.
 */
const { PUBLIC, PRIVATE } = require('./shared');
const { assertStorageConfig, driverOf } = require('./config');
const { createLocalDriver } = require('./localDriver');
const { createR2Driver } = require('./r2Driver');

let storage = null;

/** Built once from the environment. */
function getStorage() {
  if (!storage) {
    assertStorageConfig(process.env);
    storage = driverOf(process.env) === 'r2' ? createR2Driver(process.env) : createLocalDriver(process.env);
  }
  return storage;
}

/** For tests that change the environment. */
function resetStorage() {
  storage = null;
}

module.exports = { PUBLIC, PRIVATE, getStorage, resetStorage };

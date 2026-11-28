#!/usr/bin/env node
/**
 * Check the configured buckets with a throwaway object in each: write, read back, and that only the
 * public one can be opened by link.
 *   npm run storage:smoke
 */
const { randomUUID } = require('crypto');
const { PUBLIC, PRIVATE } = require('./shared');

/** @returns {Promise<{ok: true} | {ok: false, step: string, reason: string}>} */
async function smoke({ storage, fetchFn = fetch }) {
  const objects = [PUBLIC, PRIVATE].map((visibility) => ({ visibility, key: `smoke/${randomUUID()}.txt` }));
  const body = Buffer.from(`storage check ${new Date().toISOString()}`);
  let step = '';
  const check = (passed, reason) => { if (!passed) throw new Error(reason); };

  try {
    for (const { visibility, key } of objects) {
      step = `${visibility} write`;
      await storage.put(visibility, key, body, 'text/plain');
      step = `${visibility} read`;
      check((await storage.get(visibility, key))?.equals(body), 'the object read back differs');
    }
    const [open, closed] = objects;
    step = 'public link';
    const shown = await fetchFn(storage.publicUrl(open.key));
    check(shown.status === 200, `the public link answered ${shown.status}`);
    step = 'private object has no public address';
    const hidden = await fetchFn(storage.publicUrl(closed.key));
    check(hidden.status !== 200, 'a private object opened through the public address');
    return { ok: true };
  } catch (error) {
    return { ok: false, step, reason: error.cause?.message || error.message };
  } finally {
    for (const { visibility, key } of objects) {
      await storage.remove(visibility, key).catch(() => {});
    }
  }
}

async function main() {
  require('dotenv').config();
  const { getStorage } = require('./index');
  const result = await smoke({ storage: getStorage() });
  if (result.ok) {
    console.log('OK');
    return;
  }
  console.error(`FAILED at "${result.step}": ${result.reason}`);
  process.exitCode = 1;
}

module.exports = { smoke };

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

/**
 * The Daraz worker process (`npm run worker`): runs the jobs in daraz.jobs and queues token refreshes.
 * Nothing starts, and no database is loaded, unless this file is run directly.
 */
const { errorText, runOnce } = require('./daraz/jobRunner');

const POLL_MS = 5 * 1000;
const SCAN_MS = 10 * 60 * 1000;
const STALE_MS = 10 * 60 * 1000;

/** Runs a task and logs its failure, so that a database fault never ends the process. */
async function attempt(what, task) {
  try {
    await task();
  } catch (error) {
    console.error(`Daraz ${what} failed: ${errorText(error)}`);
  }
}

/** Starts the task unless its last run is still going. The task must not reject. */
function singleFlight(task) {
  let running = null;
  return {
    start() {
      if (!running) running = task().finally(() => { running = null; });
    },
    finished: () => running,
  };
}

function startWorker({ config, jobs, service, setIntervalFn = setInterval }) {
  if (!config.ready) {
    const needed = [...(config.enabled ? [] : ['DARAZ_ENABLED=true']), ...config.missing];
    throw new Error(`The Daraz worker cannot start. Set: ${needed.join(', ')}`);
  }
  const handlers = {
    'daraz.refresh_token': (payload) => service.refreshConnection(payload.connectionUuid),
  };

  // One job per poll, never two at once: a refresh holds a database connection while Daraz answers.
  const poll = singleFlight(() => attempt('job poll', () => runOnce({ jobs, handlers })));
  const scan = singleFlight(async () => {
    await attempt('stale job check', () => jobs.requeueStale(new Date(Date.now() - STALE_MS)));
    await attempt('token refresh scan', () => service.enqueueDueRefreshes());
  });

  let stopped = false;
  const unlessStopped = (flight) => () => { if (!stopped) flight.start(); };
  const timers = [
    setIntervalFn(unlessStopped(poll), POLL_MS),
    setIntervalFn(unlessStopped(scan), SCAN_MS),
  ];
  scan.start();

  return {
    /** Starts nothing more, and resolves when the running job and scan have finished. */
    async stop() {
      stopped = true;
      timers.forEach((timer) => clearInterval(timer));
      await Promise.all([poll.finished(), scan.finished()]);
    },
  };
}

/** Starts the worker and, on SIGTERM or SIGINT, stops it, closes the database pool and exits. */
function runWorker({ config, jobs, service, pool, proc = process }) {
  const worker = startWorker({ config, jobs, service });
  let closing = false;

  const shutdown = async (signal) => {
    // A repeated signal must not close the pool twice.
    if (closing) return;
    closing = true;
    console.log(`${signal} signal received: stopping the Daraz worker`);
    try {
      await worker.stop();
      await pool.end();
      proc.exit(0);
    } catch (error) {
      console.error(`Daraz worker shutdown failed: ${errorText(error)}`);
      proc.exit(1);
    }
  };

  proc.on('SIGTERM', () => shutdown('SIGTERM'));
  proc.on('SIGINT', () => shutdown('SIGINT'));
  console.log('Daraz worker started');
}

function main() {
  require('dotenv').config();
  const pool = require('./config/database');
  const jobs = require('./models/DarazJobModel');
  const { buildDarazService } = require('./daraz/buildService');

  try {
    const { config, service } = buildDarazService({ jobs });
    runWorker({ config, jobs, service, pool });
  } catch (error) {
    // No query has run yet, so the process ends by itself.
    console.error(errorText(error));
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = { startWorker, runWorker, main };

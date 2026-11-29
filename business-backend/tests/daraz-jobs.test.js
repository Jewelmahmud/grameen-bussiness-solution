jest.mock('../src/config/database', () => require('./helpers/noDb'));

const { EventEmitter } = require('events');
const pool = require('../src/config/database');
const DarazJobModel = require('../src/models/DarazJobModel');
const { backoffMs, runOnce } = require('../src/daraz/jobRunner');
const { startWorker, runWorker } = require('../src/worker');
const { loadDarazConfig } = require('../src/daraz/config');

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const t0 = new Date('2026-11-29T00:00:00.000Z');
const after = (ms) => new Date(t0.getTime() + ms);

const BUSINESS = '22222222-2222-4222-8222-222222222222';
const CONNECTION = '44444444-4444-4444-8444-444444444444';
const OTHER = '55555555-5555-4555-8555-555555555555';

const job = (extra = {}) => ({
  id: '7',
  kind: 'daraz.refresh_token',
  business_uuid: BUSINESS,
  payload: { connectionUuid: CONNECTION },
  attempts: 1,
  max_attempts: 5,
  ...extra,
});

/** A queue that hands out the given jobs once each. */
const fakeJobs = (queue = []) => {
  const waiting = [...queue];
  return {
    enqueue: jest.fn(async () => true),
    claimNext: jest.fn(async () => waiting.shift() || null),
    complete: jest.fn(async () => {}),
    fail: jest.fn(async () => {}),
    requeueStale: jest.fn(async () => 0),
  };
};

const fakeService = () => ({
  refreshConnection: jest.fn(async () => 'refreshed'),
  enqueueDueRefreshes: jest.fn(async () => 0),
});

const silentLog = () => ({ log: jest.fn(), warn: jest.fn(), error: jest.fn() });

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

/** Lets every settled promise run its callbacks. */
const flush = () => new Promise((resolve) => { setImmediate(resolve); });

describe('DarazJobModel', () => {
  const flat = (sql) => String(sql).replace(/\s+/g, ' ').trim();

  const onlyQuery = () => {
    expect(pool.query).toHaveBeenCalledTimes(1);
    const [sql, params] = pool.query.mock.calls[0];
    return { sql: flat(sql), params };
  };

  const answer = (rows, rowCount = rows.length) => pool.query.mockResolvedValueOnce({ rows, rowCount });

  beforeEach(() => {
    pool.query.mockReset();
    pool.query.mockImplementation(async () => ({ rows: [], rowCount: 0 }));
  });

  describe('enqueue', () => {
    const request = {
      kind: 'daraz.refresh_token',
      businessUuid: BUSINESS,
      payload: { connectionUuid: CONNECTION },
      dedupeKey: `refresh:${CONNECTION}`,
      runAt: after(MINUTE),
    };

    it('inserts a job and answers true', async () => {
      answer([], 1);
      await expect(DarazJobModel.enqueue(request)).resolves.toBe(true);
      const { sql, params } = onlyQuery();
      expect(sql).toMatch(/^INSERT INTO daraz\.jobs \(kind, business_uuid, payload, dedupe_key, run_at\)/);
      expect(sql).toMatch(/ON CONFLICT DO NOTHING$/);
      expect(params).toEqual([
        'daraz.refresh_token', BUSINESS, JSON.stringify({ connectionUuid: CONNECTION }),
        `refresh:${CONNECTION}`, after(MINUTE),
      ]);
    });

    it('answers false when a waiting job already holds the dedupe key', async () => {
      answer([], 0);
      await expect(DarazJobModel.enqueue(request)).resolves.toBe(false);
    });

    it('runs at once, with an empty payload, when only the kind is given', async () => {
      answer([], 1);
      await DarazJobModel.enqueue({ kind: 'daraz.refresh_token' });
      const { sql, params } = onlyQuery();
      expect(sql).toContain('COALESCE($5::timestamptz, now())');
      expect(params).toEqual(['daraz.refresh_token', null, '{}', null, null]);
    });
  });

  describe('claimNext', () => {
    it('claims one due job in a single statement that skips locked rows', async () => {
      answer([job()]);
      await expect(DarazJobModel.claimNext(t0)).resolves.toEqual(job());
      const { sql, params } = onlyQuery();
      expect(sql).toMatch(/^UPDATE daraz\.jobs SET/);
      expect(sql).toContain("status = 'running'");
      expect(sql).toContain('locked_at = $1');
      expect(sql).toContain('attempts = attempts + 1');
      expect(sql).toMatch(
        /WHERE id = \( ?SELECT id FROM daraz\.jobs WHERE status = 'queued' AND run_at <= \$1 ORDER BY run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED ?\) RETURNING \*$/,
      );
      expect(sql).not.toContain(';');
      expect(params).toEqual([t0]);
    });

    it('answers null when nothing is due', async () => {
      await expect(DarazJobModel.claimNext(t0)).resolves.toBeNull();
    });
  });

  it('complete marks the job done and releases it', async () => {
    await DarazJobModel.complete('7');
    const { sql, params } = onlyQuery();
    expect(sql).toContain("status = 'done'");
    expect(sql).toContain('locked_at = NULL');
    expect(sql).toContain('last_error = NULL');
    expect(sql).toMatch(/WHERE id = \$1$/);
    expect(params).toEqual(['7']);
  });

  describe('fail', () => {
    it('queues the job again at the retry time', async () => {
      await DarazJobModel.fail('7', { message: 'Daraz request timed out', retryAt: after(MINUTE) });
      const { sql, params } = onlyQuery();
      expect(sql).toContain("status = CASE WHEN $3::timestamptz IS NULL THEN 'failed' ELSE 'queued' END");
      expect(sql).toContain('run_at = COALESCE($3::timestamptz, run_at)');
      expect(sql).toContain('locked_at = NULL');
      expect(sql).toMatch(/WHERE id = \$1$/);
      expect(params).toEqual(['7', 'Daraz request timed out', after(MINUTE)]);
    });

    it('has no retry time when the job is given up', async () => {
      await DarazJobModel.fail('7', { message: 'no', retryAt: null });
      expect(onlyQuery().params).toEqual(['7', 'no', null]);
    });

    it('cuts a long error message to 1000 characters', async () => {
      await DarazJobModel.fail('7', { message: 'x'.repeat(5000), retryAt: null });
      expect(onlyQuery().params[1]).toBe('x'.repeat(1000));
    });
  });

  describe('requeueStale', () => {
    it('releases jobs locked before the time, and fails those out of attempts', async () => {
      answer([], 2);
      await expect(DarazJobModel.requeueStale(t0)).resolves.toBe(2);
      const { sql, params } = onlyQuery();
      expect(sql).toContain("status = CASE WHEN attempts >= max_attempts THEN 'failed' ELSE 'queued' END");
      expect(sql).toContain('locked_at = NULL');
      expect(sql).toContain('last_error = $2');
      expect(sql).toMatch(/WHERE status = 'running' AND locked_at < \$1$/);
      expect(params).toEqual([t0, 'The worker stopped while running this job']);
    });
  });
});

describe('backoffMs', () => {
  it.each([[1, 1], [2, 2], [3, 4], [4, 8], [5, 16], [6, 32], [7, 60], [10, 60], [5000, 60]])(
    'waits after attempt %i for %i minutes',
    (attempts, minutes) => {
      expect(backoffMs(attempts)).toBe(minutes * MINUTE);
    },
  );
});

describe('runOnce', () => {
  const now = () => t0;
  const run = (jobs, handler, log = silentLog()) => runOnce({
    jobs, handlers: { 'daraz.refresh_token': handler }, now, log,
  });

  it('is idle when no job is due', async () => {
    const jobs = fakeJobs();
    const handler = jest.fn();
    await expect(run(jobs, handler)).resolves.toBe('idle');
    expect(jobs.claimNext).toHaveBeenCalledWith(t0);
    expect(handler).not.toHaveBeenCalled();
    expect(jobs.complete).not.toHaveBeenCalled();
    expect(jobs.fail).not.toHaveBeenCalled();
  });

  it('completes a good job', async () => {
    const jobs = fakeJobs([job()]);
    const handler = jest.fn(async () => 'refreshed');
    await expect(run(jobs, handler)).resolves.toBe('done');
    expect(handler).toHaveBeenCalledWith({ connectionUuid: CONNECTION }, job());
    expect(jobs.complete).toHaveBeenCalledWith('7');
    expect(jobs.fail).not.toHaveBeenCalled();
  });

  it('schedules a retry for a throwing job, later each time', async () => {
    const jobs = fakeJobs([job({ attempts: 3 })]);
    await expect(run(jobs, async () => { throw new Error('Daraz request timed out'); })).resolves.toBe('retry');
    expect(jobs.fail).toHaveBeenCalledWith('7', { message: 'Daraz request timed out', retryAt: after(4 * MINUTE) });
    expect(jobs.complete).not.toHaveBeenCalled();
  });

  it('counts the retry delay from when the job failed', async () => {
    const jobs = fakeJobs([job()]);
    const clock = jest.fn().mockReturnValueOnce(t0).mockReturnValue(after(15 * SECOND));
    await runOnce({
      jobs, handlers: { 'daraz.refresh_token': async () => { throw new Error('slow'); } }, now: clock, log: silentLog(),
    });
    expect(jobs.fail.mock.calls[0][1].retryAt).toEqual(after(15 * SECOND + MINUTE));
  });

  it.each([5, 6])('marks the job failed at attempt %i of 5', async (attempts) => {
    const jobs = fakeJobs([job({ attempts })]);
    await expect(run(jobs, async () => { throw new Error('still down'); })).resolves.toBe('failed');
    expect(jobs.fail).toHaveBeenCalledWith('7', { message: 'still down', retryAt: null });
  });

  it.each(['daraz.unknown', 'toString'])('marks a job of the unknown kind %s failed', async (kind) => {
    const jobs = fakeJobs([job({ kind })]);
    const handler = jest.fn();
    await expect(run(jobs, handler)).resolves.toBe('failed');
    expect(jobs.fail).toHaveBeenCalledWith('7', { message: `Unknown job kind: ${kind}`, retryAt: null });
    expect(handler).not.toHaveBeenCalled();
    expect(jobs.complete).not.toHaveBeenCalled();
  });

  it('runs the next job after one whose token cannot be decrypted', async () => {
    const jobs = fakeJobs([job(), job({ id: '8', payload: { connectionUuid: OTHER } })]);
    const handler = jest.fn(async ({ connectionUuid }) => {
      if (connectionUuid === CONNECTION) {
        throw Object.assign(new Error('Unsupported state or unable to authenticate data'), {
          code: 'DARAZ_TOKEN_UNREADABLE',
        });
      }
    });
    await expect(run(jobs, handler)).resolves.toBe('retry');
    await expect(run(jobs, handler)).resolves.toBe('done');
    expect(jobs.complete.mock.calls).toEqual([['8']]);
    expect(jobs.fail).toHaveBeenCalledTimes(1);
  });

  it('stores and logs only the message of an error', async () => {
    const jobs = fakeJobs([job()]);
    const log = silentLog();
    const error = Object.assign(new Error('plain message'), { detail: 'hidden-token' });
    error.stack = 'Error: hidden-token\n    at somewhere';
    await run(jobs, async () => { throw error; }, log);
    expect(jobs.fail.mock.calls[0][1].message).toBe('plain message');
    const logged = [...log.log.mock.calls, ...log.warn.mock.calls, ...log.error.mock.calls];
    expect(logged).toHaveLength(1);
    expect(logged[0]).toHaveLength(1);
    expect(logged[0][0]).toContain('plain message');
    expect(logged[0][0]).not.toContain('hidden-token');
  });

  it.each([['a thrown string', 'hidden-token'], ['nothing', undefined]])(
    'does not store %s that has no message',
    async (_label, thrown) => {
      const jobs = fakeJobs([job()]);
      await expect(run(jobs, () => Promise.reject(thrown))).resolves.toBe('retry');
      expect(jobs.fail.mock.calls[0][1].message).toBe('Unknown error');
    },
  );

  it('does not count a job as failed when only marking it done fails', async () => {
    const jobs = fakeJobs([job()]);
    jobs.complete.mockRejectedValue(new Error('connection lost'));
    await expect(run(jobs, async () => {})).rejects.toThrow('connection lost');
    expect(jobs.fail).not.toHaveBeenCalled();
  });
});

describe('worker', () => {
  const READY = { enabled: true, ready: true, missing: [] };
  let timers;
  let setIntervalFn;
  let consoleError;
  let started;

  const tick = (ms) => timers.find((timer) => timer.ms === ms).fn();
  const poll = () => tick(5 * SECOND);
  const scan = () => tick(10 * MINUTE);

  const start = (jobs, service, config = READY) => {
    const worker = startWorker({ config, jobs, service, setIntervalFn });
    started.push(worker);
    return worker;
  };

  beforeEach(() => {
    timers = [];
    started = [];
    setIntervalFn = jest.fn((fn, ms) => {
      timers.push({ fn, ms });
      return `timer-${ms}`;
    });
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('can be imported without starting, listening for signals or querying', () => {
    pool.query.mockClear();
    pool.connect.mockClear();
    const before = [process.listenerCount('SIGTERM'), process.listenerCount('SIGINT')];
    const timer = jest.spyOn(global, 'setInterval');
    jest.isolateModules(() => { require('../src/worker'); });
    expect([process.listenerCount('SIGTERM'), process.listenerCount('SIGINT')]).toEqual(before);
    expect(timer).not.toHaveBeenCalled();
    expect(pool.query).not.toHaveBeenCalled();
    expect(pool.connect).not.toHaveBeenCalled();
  });

  describe('startWorker', () => {
    it('refuses to start, naming the missing settings', () => {
      const jobs = fakeJobs();
      const service = fakeService();
      const config = loadDarazConfig({ DARAZ_ENABLED: 'true', DARAZ_APP_KEY: 'key' });
      expect(() => start(jobs, service, config))
        .toThrow(/DARAZ_APP_SECRET, DARAZ_REDIRECT_URI, DARAZ_TOKEN_KEY/);
      expect(() => start(jobs, service, config)).not.toThrow(/DARAZ_APP_KEY|DARAZ_ENABLED/);
      expect(setIntervalFn).not.toHaveBeenCalled();
      expect(jobs.requeueStale).not.toHaveBeenCalled();
      expect(service.enqueueDueRefreshes).not.toHaveBeenCalled();
    });

    it('refuses to start when Daraz is switched off, naming the switch', () => {
      expect(() => start(fakeJobs(), fakeService(), loadDarazConfig({}))).toThrow(/DARAZ_ENABLED=true/);
    });

    it('polls every 5 seconds and scans every 10 minutes', () => {
      start(fakeJobs(), fakeService());
      expect(timers.map((timer) => timer.ms).sort((a, b) => a - b)).toEqual([5000, 600000]);
    });

    it('releases stale jobs and scans for refreshes at start and every 10 minutes', async () => {
      jest.useFakeTimers({ now: t0 });
      const jobs = fakeJobs();
      const service = fakeService();
      const worker = startWorker({ config: READY, jobs, service });

      await jest.advanceTimersByTimeAsync(0);
      expect(jobs.requeueStale.mock.calls).toEqual([[after(-10 * MINUTE)]]);
      expect(service.enqueueDueRefreshes).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(10 * MINUTE - 1);
      expect(service.enqueueDueRefreshes).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(1);
      expect(jobs.requeueStale).toHaveBeenLastCalledWith(t0);
      expect(jobs.requeueStale).toHaveBeenCalledTimes(2);
      expect(service.enqueueDueRefreshes).toHaveBeenCalledTimes(2);

      await worker.stop();
      await jest.advanceTimersByTimeAsync(20 * MINUTE);
      expect(service.enqueueDueRefreshes).toHaveBeenCalledTimes(2);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('releases stale jobs before it scans', async () => {
      const order = [];
      const jobs = fakeJobs();
      const service = fakeService();
      jobs.requeueStale.mockImplementation(async () => { await flush(); order.push('requeue'); });
      service.enqueueDueRefreshes.mockImplementation(async () => { order.push('scan'); });
      await start(jobs, service).stop();
      expect(order).toEqual(['requeue', 'scan']);
    });

    it('refreshes the connection named in a job', async () => {
      const jobs = fakeJobs([job()]);
      const service = fakeService();
      start(jobs, service);
      poll();
      await flush();
      expect(service.refreshConnection.mock.calls).toEqual([[CONNECTION]]);
      expect(jobs.complete).toHaveBeenCalledWith('7');
    });

    it('never runs two polls at once', async () => {
      const running = deferred();
      const jobs = fakeJobs([job(), job({ id: '8', payload: { connectionUuid: OTHER } })]);
      const service = fakeService();
      service.refreshConnection.mockImplementationOnce(() => running.promise);
      start(jobs, service);

      poll();
      await flush();
      poll();
      poll();
      await flush();
      expect(jobs.claimNext).toHaveBeenCalledTimes(1);

      running.resolve('refreshed');
      await flush();
      poll();
      await flush();
      expect(jobs.claimNext).toHaveBeenCalledTimes(2);
      expect(jobs.complete.mock.calls).toEqual([['7'], ['8']]);
    });

    it('stop waits for the running job, then nothing more starts', async () => {
      const running = deferred();
      const jobs = fakeJobs([job(), job({ id: '8' })]);
      const service = fakeService();
      service.refreshConnection.mockImplementationOnce(() => running.promise);
      const clear = jest.spyOn(global, 'clearInterval').mockImplementation(() => {});
      const worker = start(jobs, service);
      poll();
      await flush();

      const stopped = jest.fn();
      const stopping = worker.stop().then(stopped);
      await flush();
      expect(stopped).not.toHaveBeenCalled();
      expect(clear.mock.calls.map(([handle]) => handle).sort()).toEqual(['timer-5000', 'timer-600000']);

      running.resolve('refreshed');
      await stopping;
      expect(jobs.complete).toHaveBeenCalledWith('7');

      poll();
      scan();
      await flush();
      expect(jobs.claimNext).toHaveBeenCalledTimes(1);
      expect(service.enqueueDueRefreshes).toHaveBeenCalledTimes(1);
    });

    it('stop waits for a running scan', async () => {
      const running = deferred();
      const service = fakeService();
      service.enqueueDueRefreshes.mockImplementationOnce(() => running.promise);
      const worker = start(fakeJobs(), service);
      const stopped = jest.fn();
      const stopping = worker.stop().then(stopped);
      await flush();
      expect(stopped).not.toHaveBeenCalled();
      running.resolve(0);
      await stopping;
      expect(stopped).toHaveBeenCalled();
    });

    it('carries on after a database failure in a scan, logging only the message', async () => {
      const jobs = fakeJobs();
      const service = fakeService();
      jobs.requeueStale.mockRejectedValue(Object.assign(new Error('requeue lost'), { detail: 'hidden-token' }));
      service.enqueueDueRefreshes.mockRejectedValue(new Error('scan lost'));
      start(jobs, service);
      await flush();
      expect(service.enqueueDueRefreshes).toHaveBeenCalledTimes(1);

      scan();
      await flush();
      expect(service.enqueueDueRefreshes).toHaveBeenCalledTimes(2);
      expect(consoleError.mock.calls.every((call) => call.length === 1 && typeof call[0] === 'string')).toBe(true);
      expect(consoleError.mock.calls.join('\n')).toContain('requeue lost');
      expect(consoleError.mock.calls.join('\n')).toContain('scan lost');
      expect(consoleError.mock.calls.join('\n')).not.toContain('hidden-token');
    });

    it.each(['claimNext', 'complete', 'fail'])('carries on after %s fails in a poll', async (method) => {
      const jobs = fakeJobs([job(), job({ id: '8' })]);
      const service = fakeService();
      if (method === 'fail') service.refreshConnection.mockRejectedValueOnce(new Error('Daraz down'));
      jobs[method].mockRejectedValueOnce(new Error('connection lost'));
      start(jobs, service);

      poll();
      await flush();
      expect(consoleError.mock.calls.join('\n')).toContain('connection lost');

      poll();
      await flush();
      expect(jobs.claimNext).toHaveBeenCalledTimes(2);
      expect(jobs.complete).toHaveBeenCalled();
    });
  });

  describe('main', () => {
    const saved = { enabled: process.env.DARAZ_ENABLED, exitCode: process.exitCode };

    afterEach(() => {
      if (saved.enabled !== undefined) process.env.DARAZ_ENABLED = saved.enabled;
      process.exitCode = saved.exitCode;
    });

    it('loads the environment, and ends with an error when Daraz is not set up', () => {
      delete process.env.DARAZ_ENABLED;
      const config = jest.fn();
      pool.query.mockClear();
      jest.isolateModules(() => {
        // The real .env points at a real database; it is never loaded in tests.
        jest.doMock('dotenv', () => ({ config }));
        require('../src/worker').main();
      });
      jest.dontMock('dotenv');
      expect(config).toHaveBeenCalled();
      expect(process.exitCode).toBe(1);
      expect(consoleError.mock.calls.join('\n')).toContain('DARAZ_ENABLED=true');
      expect(setIntervalFn).not.toHaveBeenCalled();
      expect(pool.query).not.toHaveBeenCalled();
    });
  });

  describe('runWorker', () => {
    const fakeProcess = () => Object.assign(new EventEmitter(), { exit: jest.fn() });
    const fakePool = () => ({ end: jest.fn(async () => {}) });

    beforeEach(() => jest.useFakeTimers({ doNotFake: ['setImmediate'] }));

    it('on a stop signal waits for the running job, closes the pool once and exits', async () => {
      const running = deferred();
      const jobs = fakeJobs([job()]);
      const service = fakeService();
      service.refreshConnection.mockImplementationOnce(() => running.promise);
      const proc = fakeProcess();
      const db = fakePool();
      runWorker({ config: READY, jobs, service, pool: db, proc });
      await jest.advanceTimersByTimeAsync(5 * SECOND);

      proc.emit('SIGTERM');
      proc.emit('SIGINT');
      proc.emit('SIGINT');
      await flush();
      expect(db.end).not.toHaveBeenCalled();
      expect(proc.exit).not.toHaveBeenCalled();

      running.resolve('refreshed');
      await flush();
      expect(jobs.complete).toHaveBeenCalledWith('7');
      expect(db.end).toHaveBeenCalledTimes(1);
      expect(proc.exit.mock.calls).toEqual([[0]]);
    });

    it.each(['SIGTERM', 'SIGINT'])('stops on %s', async (signal) => {
      const proc = fakeProcess();
      const db = fakePool();
      runWorker({ config: READY, jobs: fakeJobs(), service: fakeService(), pool: db, proc });
      proc.emit(signal);
      await flush();
      expect(db.end).toHaveBeenCalledTimes(1);
      expect(proc.exit).toHaveBeenCalledWith(0);
    });

    it('exits with an error when the pool cannot be closed', async () => {
      const proc = fakeProcess();
      const db = { end: jest.fn(async () => { throw new Error('pool stuck'); }) };
      runWorker({ config: READY, jobs: fakeJobs(), service: fakeService(), pool: db, proc });
      proc.emit('SIGTERM');
      await flush();
      expect(proc.exit.mock.calls).toEqual([[1]]);
      expect(consoleError.mock.calls.join('\n')).toContain('pool stuck');
    });
  });
});

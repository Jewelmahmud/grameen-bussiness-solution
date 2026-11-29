/** Runs one queued Daraz job. The queue (jobs), the handlers by job kind, the clock and the log are passed in. */
const MINUTE_MS = 60 * 1000;
const MAX_BACKOFF_MS = 60 * MINUTE_MS;

/** The wait before the next try: 1, 2, 4, 8, 16 ... minutes, at most 60. */
const backoffMs = (attempts) => Math.min(MINUTE_MS * 2 ** (attempts - 1), MAX_BACKOFF_MS);

/** Only the message: the stack and other fields of an error may hold text that was not redacted. */
const errorText = (error) => String(error?.message || 'Unknown error');

/**
 * Claims the next due job and runs it. Answers 'idle', 'done', 'retry' or 'failed'.
 * Rejects only when the queue itself fails; the job then stays running until it is released as stale.
 */
async function runOnce({ jobs, handlers, now = () => new Date(), log = console }) {
  const job = await jobs.claimNext(now());
  if (!job) return 'idle';
  const name = `Daraz job ${job.id} (${job.kind})`;

  if (!Object.hasOwn(handlers, job.kind)) {
    const message = `Unknown job kind: ${job.kind}`;
    await jobs.fail(job.id, { message, retryAt: null });
    log.error(`${name} failed: ${message}`);
    return 'failed';
  }

  try {
    await handlers[job.kind](job.payload, job);
  } catch (error) {
    const message = errorText(error);
    const retryAt = job.attempts < job.max_attempts
      ? new Date(now().getTime() + backoffMs(job.attempts))
      : null;
    await jobs.fail(job.id, { message, retryAt });
    log.warn(`${name} attempt ${job.attempts} failed: ${message}`);
    return retryAt ? 'retry' : 'failed';
  }

  // Outside the try: the work is done, so a queue failure here must not count against the job.
  await jobs.complete(job.id);
  return 'done';
}

module.exports = { backoffMs, errorText, runOnce };

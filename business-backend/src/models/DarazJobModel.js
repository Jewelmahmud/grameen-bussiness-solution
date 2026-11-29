/**
 * The Daraz job queue (daraz.jobs). Uses pool.query, never SafeQuery.execute: it rejects parameters that
 * job kinds and error messages contain. The methods are passed around with the class, so they do not use `this`.
 */
const pool = require('../config/database');

const ERROR_MAX = 1000;
const STALE_ERROR = 'The worker stopped while running this job';

class DarazJobModel {
  /** False when a waiting or running job already has this dedupe key. Without runAt the job is due at once. */
  static async enqueue({ kind, businessUuid, payload, dedupeKey, runAt }) {
    const result = await pool.query(
      `INSERT INTO daraz.jobs (kind, business_uuid, payload, dedupe_key, run_at)
       VALUES ($1,$2,$3,$4,COALESCE($5::timestamptz, now()))
       ON CONFLICT DO NOTHING`,
      [kind, businessUuid ?? null, JSON.stringify(payload ?? {}), dedupeKey ?? null, runAt ?? null],
    );
    return result.rowCount > 0;
  }

  /** Takes the oldest due job and counts the attempt. One statement, so two workers never get the same job. */
  static async claimNext(now) {
    const result = await pool.query(
      `UPDATE daraz.jobs SET status = 'running', locked_at = $1, attempts = attempts + 1, updated_at = $1
       WHERE id = (
         SELECT id FROM daraz.jobs WHERE status = 'queued' AND run_at <= $1
         ORDER BY run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
       RETURNING *`,
      [now],
    );
    return result.rows[0] || null;
  }

  static async complete(id) {
    await pool.query(
      `UPDATE daraz.jobs SET status = 'done', locked_at = NULL, last_error = NULL, updated_at = now()
       WHERE id = $1`,
      [id],
    );
  }

  /** Queues the job again for retryAt; without a retryAt it has failed for good. */
  static async fail(id, { message, retryAt }) {
    await pool.query(
      `UPDATE daraz.jobs SET status = CASE WHEN $3::timestamptz IS NULL THEN 'failed' ELSE 'queued' END,
         run_at = COALESCE($3::timestamptz, run_at), last_error = $2, locked_at = NULL, updated_at = now()
       WHERE id = $1`,
      [id, String(message).slice(0, ERROR_MAX), retryAt ?? null],
    );
  }

  /**
   * Releases jobs still running since before the given time: their worker died. The claim already counted
   * the attempt, so a job that keeps killing the worker ends as failed. Answers how many were released.
   */
  static async requeueStale(before) {
    const result = await pool.query(
      `UPDATE daraz.jobs SET status = CASE WHEN attempts >= max_attempts THEN 'failed' ELSE 'queued' END,
         last_error = $2, locked_at = NULL, updated_at = now()
       WHERE status = 'running' AND locked_at < $1`,
      [before, STALE_ERROR],
    );
    return result.rowCount;
  }
}

module.exports = DarazJobModel;

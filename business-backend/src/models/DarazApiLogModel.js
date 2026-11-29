/**
 * The Daraz call log, for support. Uses pool.query, never SafeQuery.execute: it rejects parameters that
 * API paths and Daraz messages contain.
 */
const pool = require('../config/database');

const MESSAGE_MAX = 1000;

/** Text cut to what its column holds, so a long value never loses the row. */
const cut = (value, size) => (value === undefined || value === null ? null : String(value).slice(0, size));

class DarazApiLogModel {
  /** Takes the client's logCall entry. Passed around as a plain function, so it must not use `this`. */
  static async record({ businessUuid, path, httpStatus, code, errorType, requestId, durationMs, message }) {
    await pool.query(
      `INSERT INTO daraz.api_log
         (business_uuid, path, http_status, code, error_type, request_id, duration_ms, message)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        businessUuid ?? null,
        cut(path, 120),
        httpStatus ?? null,
        cut(code, 80),
        cut(errorType, 20),
        cut(requestId, 80),
        durationMs ?? null,
        cut(message, MESSAGE_MAX),
      ],
    );
  }
}

module.exports = DarazApiLogModel;

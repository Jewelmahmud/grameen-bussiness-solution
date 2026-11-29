/**
 * Daraz seller connections: sign-in, settings, disconnect and token refresh. Everything with I/O is passed in:
 * client (Daraz), model, jobs, transaction (SafeQuery.transaction) and audit (utils/auditLog).
 */
const crypto = require('crypto');
const { DarazError } = require('./client');
const { encryptToken, decryptToken } = require('./tokenCipher');
const {
  planTokenSet, mergeRefreshExpiry, needsRefresh, canRefresh, publicView, authorizeUrl,
} = require('./connectionRules');

const TERMS_VERSION = 'draft-1';
const STATE_LIFETIME_MS = 30 * 60 * 1000;
// The same window needsRefresh uses.
const REFRESH_WINDOW_MS = 60 * 60 * 1000;
const MAX_STOCK_BUFFER = 100000;
const SELLER_INDEX = 'ux_daraz_connections_seller';
// PostgreSQL error code for a missing table.
const UNDEFINED_TABLE = '42P01';
// Stored in last_error, which the vendor sees.
const REFRESH_FAILED = 'Daraz টোকেন নবায়ন করা যায়নি';
const CONNECTION_ENDED = 'Daraz সংযোগের মেয়াদ শেষ হয়েছে। আবার সংযোগ করুন';

const fail = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });
const notConnected = () => fail(404, 'DARAZ_NOT_CONNECTED', 'কোনো Daraz অ্যাকাউন্ট সংযুক্ত নেই');
const badSettings = (message) => fail(400, 'DARAZ_BAD_SETTINGS', message);
const hashState = (state) => crypto.createHash('sha256').update(state).digest('hex');
const isText = (value) => typeof value === 'string' && value.length > 0;
const auditEntry = (scope, userId, action, row) => ({
  tenantUuid: scope.tenantUuid,
  businessUuid: scope.businessUuid,
  actorUuid: userId,
  action,
  entityType: 'daraz_connection',
  entityUuid: row.connection_uuid,
  details: { sellerId: row.seller_id, shortCode: row.short_code },
});

function readTokens(response, now) {
  try {
    return planTokenSet(response, now);
  } catch (error) {
    throw Object.assign(error, { code: 'DARAZ_API_ERROR' });
  }
}

/** The seller profile in an answer from /seller/get. */
function readSeller(response) {
  const data = response?.data;
  const sellerId = String(data?.seller_id ?? '').trim();
  if (!sellerId) throw fail(502, 'DARAZ_API_ERROR', 'Daraz থেকে বিক্রেতার তথ্য পাওয়া যায়নি');
  return { sellerId, sellerName: data.name || null, shortCode: data.short_code || null };
}

/** The text with every secret removed, also where it is repeated URL encoded. */
function withoutSecrets(text, secrets) {
  return secrets
    .filter(Boolean)
    .flatMap((secret) => [secret, encodeURIComponent(secret), new URLSearchParams({ s: secret }).toString().slice(2)])
    .reduce((clean, secret) => clean.split(secret).join('[redacted]'), String(text));
}

/** What to store about a failed refresh. Only messages from Daraz or from this module are kept. */
function refreshErrorText(error, secrets) {
  if (error instanceof DarazError) {
    const code = error.code ? ` (${error.code})` : '';
    return withoutSecrets(`${REFRESH_FAILED}: ${error.message}${code}`, secrets);
  }
  return String(error.code || '').startsWith('DARAZ_') ? error.message : REFRESH_FAILED;
}

function createConnectionService({
  config, client, model, jobs, transaction, audit, now = () => new Date(),
}) {
  async function startConnect({ scope, userId, termsVersion }) {
    if (termsVersion !== TERMS_VERSION) {
      throw fail(400, 'DARAZ_TERMS_REQUIRED', 'Daraz সংযোগের আগে বর্তমান শর্তাবলিতে সম্মতি দিন');
    }
    const state = crypto.randomBytes(32).toString('hex');
    await model.createState({
      stateHash: hashState(state),
      tenantUuid: scope.tenantUuid,
      businessUuid: scope.businessUuid,
      userUuid: userId,
      termsVersion,
      expiresAt: new Date(now().getTime() + STATE_LIFETIME_MS),
    });
    return { authorizeUrl: authorizeUrl(config, state) };
  }

  /** The business comes from the stored state, not from what the vendor has selected on return. */
  async function completeConnect({ tenantUuid, userId, code, state }) {
    const invalidState = () => fail(
      400, 'DARAZ_STATE_INVALID', 'Daraz সংযোগের অনুরোধটি অবৈধ বা মেয়াদোত্তীর্ণ। আবার সংযোগ শুরু করুন',
    );
    if (!isText(code) || !isText(state)) throw invalidState();
    // Spent before Daraz is called, so a repeated return page cannot use the code twice.
    const signIn = await model.consumeState({
      stateHash: hashState(state), tenantUuid, userUuid: userId, now: now(),
    });
    if (!signIn) throw invalidState();

    const scope = { tenantUuid, businessUuid: signIn.business_uuid };
    const requestedAt = now();
    // POST keeps the code out of the URL.
    const answer = await client.call({
      path: '/auth/token/create', method: 'POST', params: { code }, businessUuid: scope.businessUuid,
    });
    const tokens = readTokens(answer, requestedAt);
    const seller = readSeller(await client.call({
      path: '/seller/get', accessToken: tokens.accessToken, businessUuid: scope.businessUuid,
    }));

    let saved;
    try {
      saved = await transaction(async (db) => {
        // Two completions of one business run one after the other, so the seller check below sees the first.
        await db.query(
          'SELECT pg_advisory_xact_lock(hashtext($1))',
          [`daraz.connections:${scope.tenantUuid}:${scope.businessUuid}`],
        );
        const existing = await model.findByBusiness(scope, db);
        if (existing && String(existing.seller_id) !== seller.sellerId) {
          throw fail(
            409, 'DARAZ_DIFFERENT_SELLER',
            'এই ব্যবসাটি অন্য একটি Daraz অ্যাকাউন্টের সাথে যুক্ত। আগে সেটি বিচ্ছিন্ন করুন',
          );
        }
        const row = await model.save(db, {
          tenant_uuid: scope.tenantUuid,
          business_uuid: scope.businessUuid,
          seller_id: seller.sellerId,
          seller_name: seller.sellerName,
          short_code: seller.shortCode,
          access_token_enc: encryptToken(tokens.accessToken, config.tokenKey),
          refresh_token_enc: encryptToken(tokens.refreshToken, config.tokenKey),
          access_expires_at: tokens.accessExpiresAt,
          refresh_expires_at: tokens.refreshExpiresAt,
          warehouse_uuid: await model.primaryWarehouse(db, scope),
          terms_version: signIn.terms_version,
          terms_accepted_by: userId,
          terms_accepted_at: signIn.created_at,
          connected_by_uuid: userId,
        });
        await audit.record(db, auditEntry(scope, userId, 'daraz.connect', row));
        return row;
      });
    } catch (error) {
      if (error.code === '23505' && error.constraint === SELLER_INDEX) {
        throw fail(409, 'DARAZ_SELLER_IN_USE', 'এই Daraz বিক্রেতা অ্যাকাউন্টটি অন্য একটি ব্যবসার সাথে যুক্ত আছে');
      }
      throw error;
    }
    return { ...publicView(saved, now()), businessUuid: scope.businessUuid };
  }

  /** Null also before migration 039 has made the tables, so status works on a server deployed ahead of it. */
  async function findForStatus(scope) {
    try {
      return await model.findByBusiness(scope);
    } catch (error) {
      if (error.code === UNDEFINED_TABLE) return null;
      throw error;
    }
  }

  async function getStatus(scope) {
    const row = await findForStatus(scope);
    const warehouses = await model.listWarehouses(scope);
    return {
      enabled: true,
      termsVersion: TERMS_VERSION,
      connection: publicView(row, now()),
      warehouses: warehouses.map((w) => ({ warehouseUuid: w.warehouse_uuid, name: w.name })),
    };
  }

  async function updateSettings(scope, { warehouseUuid, stockBuffer }) {
    if (!Number.isInteger(stockBuffer) || stockBuffer < 0 || stockBuffer > MAX_STOCK_BUFFER) {
      throw badSettings('স্টক বাফার ০ থেকে ১,০০,০০০ এর মধ্যে একটি পূর্ণসংখ্যা হতে হবে');
    }
    if (!await model.warehouseBelongs(scope, warehouseUuid)) {
      throw badSettings('নির্বাচিত গুদামটি এই ব্যবসার সক্রিয় গুদাম নয়');
    }
    const row = await model.updateSettings(scope, { warehouseUuid, stockBuffer });
    if (!row) throw notConnected();
    return publicView(row, now());
  }

  async function disconnect(scope, userId) {
    await transaction(async (db) => {
      const removed = await model.remove(db, scope);
      if (!removed) throw notConnected();
      await audit.record(db, auditEntry(scope, userId, 'daraz.disconnect', removed));
    });
    return { disconnected: true };
  }

  /** Runs inside the transaction that holds the row lock. A failure is returned, so that its record is committed. */
  async function refreshLocked(db, connectionUuid) {
    const row = await model.lockForRefresh(db, connectionUuid);
    if (!row || row.status !== 'active') return { result: 'skipped' };

    const requestedAt = now();
    // Before needsRefresh, which is false for a row that cannot be refreshed any more.
    if (!canRefresh(row, requestedAt) && new Date(row.access_expires_at) <= requestedAt) {
      await model.recordRefreshError(db, connectionUuid, CONNECTION_ENDED, 'needs_reconnect');
      return { result: 'needs_reconnect' };
    }
    if (!needsRefresh(row, requestedAt)) return { result: 'skipped' };

    const secrets = [config.appSecret];
    let tokens;
    try {
      let refreshToken;
      try {
        refreshToken = decryptToken(row.refresh_token_enc, config.tokenKey);
      } catch {
        throw fail(500, 'DARAZ_TOKEN_UNREADABLE', 'সংরক্ষিত Daraz টোকেন পড়া যায়নি');
      }
      secrets.push(refreshToken);
      const answer = await client.call({
        path: '/auth/token/refresh',
        method: 'POST',
        params: { refresh_token: refreshToken },
        businessUuid: row.business_uuid,
      });
      tokens = readTokens(answer, requestedAt);
    } catch (error) {
      // Only Daraz refusing the token ends the connection; our own faults must not disconnect sellers.
      const status = error.authFailed ? 'needs_reconnect' : 'active';
      await model.recordRefreshError(db, connectionUuid, refreshErrorText(error, secrets), status);
      if (error.authFailed) return { result: 'needs_reconnect' };
      // The job queue stores this message too.
      error.message = withoutSecrets(error.message, secrets);
      return { error };
    }

    // Outside the try: after a failed statement the transaction accepts nothing more, so it must roll back.
    await model.saveTokens(db, connectionUuid, {
      accessTokenEnc: encryptToken(tokens.accessToken, config.tokenKey),
      refreshTokenEnc: encryptToken(tokens.refreshToken, config.tokenKey),
      accessExpiresAt: tokens.accessExpiresAt,
      refreshExpiresAt: mergeRefreshExpiry(row.refresh_expires_at, tokens.refreshExpiresAt),
    });
    return { result: 'refreshed' };
  }

  /**
   * The row stays locked while Daraz is called, so two workers never spend one refresh token.
   * Rejects after the error is committed.
   */
  async function refreshConnection(connectionUuid) {
    const outcome = await transaction((db) => refreshLocked(db, connectionUuid));
    if (outcome.error) throw outcome.error;
    return outcome.result;
  }

  async function enqueueDueRefreshes() {
    const due = await model.listDueForRefresh(new Date(now().getTime() + REFRESH_WINDOW_MS));
    let queued = 0;
    for (const { connection_uuid: connectionUuid, business_uuid: businessUuid } of due) {
      const added = await jobs.enqueue({
        kind: 'daraz.refresh_token',
        businessUuid,
        payload: { connectionUuid },
        dedupeKey: `refresh:${connectionUuid}`,
      });
      if (added) queued += 1;
    }
    return queued;
  }

  return {
    startConnect, completeConnect, getStatus, updateSettings, disconnect, refreshConnection, enqueueDueRefreshes,
  };
}

module.exports = { createConnectionService };

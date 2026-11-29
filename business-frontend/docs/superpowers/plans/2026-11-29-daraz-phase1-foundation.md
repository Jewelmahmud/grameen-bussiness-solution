# Daraz Phase 1 (Foundation) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A vendor can connect and disconnect their Daraz seller account from Grameen Business, and a worker process keeps the access token fresh.

**Architecture:** A `daraz` module inside the existing backend (signing, client, token encryption, connection service) with its own `daraz` database schema, plus a second process (`src/worker.js`) running a Postgres job queue. Daraz redirects back to an ERP page, which completes the connection with a signed-in API call.

**Tech Stack:** Node 18+ (built-in `fetch` and `crypto`), Express, PostgreSQL (`pg`), Jest and Supertest; React (CRA) with MUI in `business-frontend`. No new dependencies.

**Spec:** `business-frontend/docs/superpowers/specs/2026-11-29-daraz-integration-design.md` (phase 1 of §7). Phases 2 to 6 get their own plans. The per-seller rate limiter of §6 comes with phase 3, when call volume starts; phase 1 has job back-off only.

All paths are from the repository root, `grameen-bussiness-solution/`.

## Global Constraints

- **Coordination:** read `business-frontend/docs/agent-worklog.md` first, add an Active row listing the files below, and never edit a file in another Active row. On 2026-11-29 the R2 row claimed `src/index.js`, `env.example`, Docker and deploy files, and `kycDocumentController` is in its area; the storefront row claimed `app.js` and `publicRoutes.js`. This plan edits none of `app.js`, `src/index.js` or `publicRoutes.js`; Task 9 waits for the R2 row.
- **No commits** unless the owner asks. Each task ends with a passing test run, not a commit.
- **Test-first.** Backend tests start with `jest.mock('../src/config/database', () => require('./helpers/noDb'));`. `.env` points at a live database.
- **Daraz models query with `pool.query` or a transaction `client.query`, never `SafeQuery.execute`:** it rejects parameters containing words such as `create`, `update`, `delete` or `#`, which appear in API paths, Daraz messages, shop names and by chance in encrypted tokens.
- Migration is additive and safe to run twice; no `DROP`, `TRUNCATE` or `DELETE FROM`. Number **039** (take the next free one if taken). Ask the owner before applying it to the local database.
- Secrets (`DARAZ_APP_SECRET`, `DARAZ_TOKEN_KEY`) only in the server environment. Tokens are never logged, returned by an API or put in an error message.
- Feature key `daraz`: plans `dokandar`, `byabshayi`, `enterprise` only (legacy tenants keep everything, as today).
- `DARAZ_ENABLED` is off unless set to `true`.
- Staging and development connect only the Daraz test account.
- Do not copy Daraz data into Grameen Bazaar tables or screens.
- User-facing text is Bangla; server code comments and logs are English.
- Fixed values: terms version `draft-1`; sign-in state lifetime 30 minutes; refresh window 60 minutes; reconnect warning 7 days; refresh scan every 10 minutes; job poll every 5 seconds; stale running job 10 minutes; HTTP timeout 15000 ms; API base `https://api.daraz.com.bd/rest`; authorise URL `https://api.daraz.com.bd/oauth/authorize`.
- Backend tests: `cd business-backend; npx jest --ci <file>`. ERP tests: `cd business-frontend; $env:CI='true'; npx react-scripts test --watchAll=false --testTimeout=20000 <path>`.

## Review Focus

1. The return page loads or runs twice: one completion request, no error shown over a successful connection (Tasks 5, 8).
2. Our own mistake (wrong app secret, bad signature) during refresh: sellers stay connected and the error is recorded; they are not told to reconnect (Task 5).
3. A Daraz shop already connected to another business: refused with 409, nobody's tokens overwritten (Task 5).
4. One connection's token cannot be decrypted (key changed): that job fails and records why; the worker keeps serving others (Task 7).
5. The vendor switched business or another user opens the return link: the connection goes to the business that started it; a different user is refused (Task 5).

## File structure

| File | Responsibility |
|---|---|
| `business-backend/src/daraz/config.js` | Read and check settings |
| `business-backend/src/daraz/tokenCipher.js` | Encrypt and decrypt tokens |
| `business-backend/src/daraz/signing.js` | Request signature |
| `business-backend/src/daraz/client.js` | HTTP calls, errors, call log hook |
| `business-backend/src/daraz/connectionRules.js` | Pure rules for tokens and views |
| `business-backend/src/daraz/connectionService.js` | Connect, settings, disconnect, refresh |
| `business-backend/src/daraz/jobRunner.js` | Run queued jobs with back-off |
| `business-backend/src/worker.js` | Worker process entry |
| `business-backend/src/models/Daraz{Connection,Job,ApiLog}Model.js` | SQL for the `daraz` schema |
| `business-backend/src/controllers/darazController.js`, `src/routes/darazRoutes.js` | HTTP |
| `business-backend/schemas/migrations/039_daraz_foundation.sql` | Schema and plan feature |
| `business-frontend/src/daraz/{DarazPage,DarazCallbackPage}.js` | ERP screens |

---

### Task 1: Settings, token encryption, request signature

**Files:** Create `src/daraz/{config,tokenCipher,signing}.js`; Test `tests/daraz-crypto.test.js` (all under `business-backend/`).

**Interfaces (Produces):**
- `loadDarazConfig(env = process.env)` → `{ enabled, ready, missing: string[], appKey, appSecret, tokenKey: Buffer|null, redirectUri, apiBase, authApiBase, authUrl }`. `ready = enabled && missing.length === 0`. `missing` names `DARAZ_APP_KEY`, `DARAZ_APP_SECRET`, `DARAZ_REDIRECT_URI`, `DARAZ_TOKEN_KEY` (also when it is not base64 of 32 bytes). `authApiBase` comes from `DARAZ_AUTH_API_BASE`, default `apiBase`.
- `encryptToken(plain: string, key: Buffer): string`, `decryptToken(blob: string, key: Buffer): string` (AES-256-GCM, random 12-byte IV, format `v1.<iv>.<tag>.<data>` in base64).
- `signRequest(apiPath: string, params: object, appSecret: string): string`.

- [ ] **Step 1: Write the failing tests**

```js
// the example in Daraz's "HTTP request sample" guide
expect(signRequest('/order/get', {
  timestamp: '1517820392000', order_id: '1234', sign_method: 'sha256', app_key: '123456', access_token: 'test',
}, 'helloworld')).toBe('4190D32361CFB9581350222F345CB77F3B19F0E31D162316848A2C1FFD5FAB4A');
// 'sign' and empty values are left out
expect(signRequest('/a', { x: '1', sign: 'zz', y: '', z: undefined }, 's')).toBe(signRequest('/a', { x: '1' }, 's'));

const key = Buffer.alloc(32, 7);
const a = encryptToken('tok-123', key);
expect(a).toMatch(/^v1\./);
expect(a).not.toContain('tok-123');
expect(encryptToken('tok-123', key)).not.toBe(a);
expect(decryptToken(a, key)).toBe('tok-123');
expect(() => decryptToken(a, Buffer.alloc(32, 8))).toThrow();
expect(() => decryptToken(a.slice(0, -4) + 'AAAA', key)).toThrow();

expect(loadDarazConfig({})).toMatchObject({ enabled: false, ready: false });
const full = { DARAZ_ENABLED: 'true', DARAZ_APP_KEY: 'k', DARAZ_APP_SECRET: 's', DARAZ_REDIRECT_URI: 'https://erp.test/cb', DARAZ_TOKEN_KEY: key.toString('base64') };
expect(loadDarazConfig(full)).toMatchObject({ ready: true, missing: [], apiBase: 'https://api.daraz.com.bd/rest', authUrl: 'https://api.daraz.com.bd/oauth/authorize' });
expect(loadDarazConfig({ ...full, DARAZ_TOKEN_KEY: 'c2hvcnQ=' }).missing).toEqual(['DARAZ_TOKEN_KEY']);
```

- [ ] **Step 2:** `npx jest --ci tests/daraz-crypto.test.js` → FAIL, modules not found.
- [ ] **Step 3:** Implement the three modules. Signature: sort keys by code unit order, join `key+value`, prefix the API path, HMAC-SHA256, upper-case hex.
- [ ] **Step 4:** Same command → PASS.

### Task 2: Daraz client

**Files:** Create `src/daraz/client.js`; Test `tests/daraz-client.test.js`.

**Interfaces:**
- Consumes: `signRequest`, the config object.
- Produces: `createDarazClient({ config, fetchFn = fetch, now = Date.now, logCall = async () => {} })` → `{ call({ path, method = 'GET', params = {}, accessToken = null, businessUuid = null }): Promise<object> }` and `class DarazError extends Error { code, type, requestId, httpStatus, retryable, authFailed }`.
- `logCall({ businessUuid, path, httpStatus, code, errorType, requestId, durationMs, message })`.

- [ ] **Step 1: Write the failing tests** with a fake `fetchFn`:
  - `GET /seller/get`: URL starts `https://api.daraz.com.bd/rest/seller/get?`, has `app_key`, `timestamp` = `now()`, `sign_method=sha256`, `access_token`, and `sign` equal to `signRequest` over the other parameters.
  - `POST`: parameters go as an `application/x-www-form-urlencoded` body, none in the URL.
  - a path starting `/auth/` uses `authApiBase`.
  - body `{ code: '0', data: {...} }` resolves to the whole body.
  - body `{ code: 'IllegalAccessToken', type: 'ISV', message: 'm', request_id: 'r' }` rejects with `DarazError` `{ authFailed: true, retryable: false, requestId: 'r' }`; `IllegalRefreshToken` the same.
  - `IncompleteSignature` → `{ authFailed: false, retryable: false }`.
  - `retryable: true` for codes `901`, `6`, `1000`, type `ISP`, HTTP 429 or 5xx, a thrown network error, a timeout (15000 ms through `AbortSignal.timeout`), and a non-JSON body.
  - `logCall` is called once on success and on failure, and its argument serialised contains neither the access token, the app secret nor the `code`/`refresh_token` parameter values.
  - a rejecting `logCall` does not change the result of `call`.
- [ ] **Step 2:** `npx jest --ci tests/daraz-client.test.js` → FAIL.
- [ ] **Step 3:** Implement. The error message is Daraz's `message`; never include request parameters.
- [ ] **Step 4:** → PASS.

### Task 3: Database schema and plan feature

**Files:**
- Create: `schemas/migrations/039_daraz_foundation.sql`; Test `tests/migration-039.test.js`.
- Modify: `src/plans/entitlements.js` (`FEATURES` gains `'daraz'`), `src/plans/packs.js` (`CORE_FEATURES` gains `'daraz'`); extend `tests/entitlements.test.js`.

**Produces:** tables (all times `TIMESTAMPTZ`):
- `daraz.connections`: `connection_uuid UUID PK`, `tenant_uuid` and `business_uuid` (`NOT NULL`, foreign keys with `ON DELETE CASCADE`, `business_uuid UNIQUE`), `seller_id VARCHAR(40) NOT NULL` (unique index `ux_daraz_connections_seller`), `seller_name`, `short_code`, `access_token_enc TEXT NOT NULL`, `refresh_token_enc TEXT NOT NULL`, `access_expires_at NOT NULL`, `refresh_expires_at` (nullable), `warehouse_uuid`, `stock_buffer INT NOT NULL DEFAULT 0 CHECK (stock_buffer >= 0)`, `status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','needs_reconnect'))`, `last_error TEXT`, `terms_version VARCHAR(20) NOT NULL`, `terms_accepted_by UUID NOT NULL`, `terms_accepted_at NOT NULL`, `connected_by_uuid`, `created_at`, `updated_at`.
- `daraz.oauth_states`: `state_hash CHAR(64) PK`, `tenant_uuid`, `business_uuid`, `user_uuid`, `terms_version` (all `NOT NULL`), `expires_at NOT NULL`, `used_at`, `created_at`.
- `daraz.jobs`: `id BIGSERIAL PK`, `kind VARCHAR(60) NOT NULL`, `business_uuid`, `payload JSONB NOT NULL DEFAULT '{}'`, `dedupe_key VARCHAR(200)`, `status VARCHAR(10) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed'))`, `run_at NOT NULL DEFAULT now()`, `attempts INT NOT NULL DEFAULT 0`, `max_attempts INT NOT NULL DEFAULT 5`, `locked_at`, `last_error`, `created_at`, `updated_at`; unique index on `dedupe_key` `WHERE status IN ('queued','running')`; index `(status, run_at)`.
- `daraz.api_log`: `id BIGSERIAL PK`, `business_uuid`, `path VARCHAR(120)`, `http_status INT`, `code VARCHAR(80)`, `error_type VARCHAR(20)`, `request_id VARCHAR(80)`, `duration_ms INT`, `message TEXT`, `created_at`; index `(created_at)`.
- Adds `"daraz"` to `features` of the three paid plans, following the `restaurant` update in `024_restaurant_kitchen.sql`.

- [ ] **Step 1: Write the failing tests.** Migration test in the style of `tests/migration-010.test.js`: `CREATE SCHEMA IF NOT EXISTS daraz`; each table with `IF NOT EXISTS`; the named unique and partial indexes; the plan update names exactly `dokandar`, `byabshayi`, `enterprise` and is guarded by `NOT (features ? 'daraz')`; no match for `/\bDROP\b|\bTRUNCATE\b|\bDELETE FROM\b/i`. Entitlement tests:

```js
const paid = { code: 'dokandar', features: ['marketplace', 'daraz'], limits: {}, subscription_amount: 499,
  subscription_status: 'active', subscription_end_date: '2099-01-01' };
expect(hasFeature(entitlementsFromPlan(paid), 'daraz')).toBe(true);
expect(hasFeature(entitlementsFromPlan(paid, { featureMode: 'packs', subIndustryId: 'x', packIds: [] }), 'daraz')).toBe(true);
expect(hasFeature(entitlementsFromPlan({ ...paid, subscription_status: 'expired', subscription_end_date: '2000-01-01' }), 'daraz')).toBe(false);
```

- [ ] **Step 2:** `npx jest --ci tests/migration-039.test.js tests/entitlements` → FAIL.
- [ ] **Step 3:** Write the SQL and the two one-line code changes. Do not apply the migration yet (Task 9).
- [ ] **Step 4:** → PASS, including `tests/entitlements-packs.test.js`.

### Task 4: Connection rules and models

**Files:** Create `src/daraz/connectionRules.js`, `src/models/{DarazConnectionModel,DarazApiLogModel}.js`; Test `tests/daraz-connection-model.test.js`.

**Consumes:** tables of Task 3.

**Produces:**
- `planTokenSet(response, now: Date)` → `{ accessToken, refreshToken, accessExpiresAt: Date, refreshExpiresAt: Date|null }`; throws status 502 when a token or a positive `expires_in` is missing; `refresh_expires_in` 0 or absent → `null`.
- `mergeRefreshExpiry(oldDate, newDate)` → `null` when `newDate` is null, else the earlier of the two (a refresh never extends it).
- `needsRefresh(row, now)`, `canRefresh(row, now)`, `publicView(row, now)` → `{ connected, sellerId, sellerName, shortCode, status, warehouseUuid, stockBuffer, accessExpiresAt, reconnectBy, reconnectSoon, lastError }` (`publicView(null)` → `{ connected: false }`).
- `authorizeUrl(config, state)`: `response_type=code`, `force_auth=true`, `redirect_uri`, `client_id`, `state`.
- `DarazConnectionModel` static: `createState({ stateHash, tenantUuid, businessUuid, userUuid, termsVersion, expiresAt })`, `consumeState({ stateHash, tenantUuid, userUuid, now })` → `{ business_uuid, terms_version, created_at } | null`, `findByBusiness({ tenantUuid, businessUuid }, db = pool)`, `findByUuid(connectionUuid)`, `primaryWarehouse(client, scope)`, `warehouseBelongs(scope, warehouseUuid)` → boolean, `save(client, row)`, `lockForRefresh(client, connectionUuid)` → row or null, `saveTokens(client, connectionUuid, tokens)` (also sets `status='active'`, `last_error=NULL`), `recordRefreshError(client, connectionUuid, message, status)`, `listDueForRefresh(before: Date)` → `[{ connection_uuid, business_uuid }]`, `updateSettings(scope, { warehouseUuid, stockBuffer })`, `remove(client, scope)` → row or null.
- `DarazApiLogModel.record(entry)` takes the `logCall` shape.

- [ ] **Step 1: Write the failing tests:**
  - `planTokenSet({ access_token: 'a', refresh_token: 'r', expires_in: 3600, refresh_expires_in: 7200 }, t0)` gives `t0+1h` and `t0+2h`; `refresh_expires_in: 0` gives `null`; missing `access_token` throws.
  - `mergeRefreshExpiry(t1, t2later)` is `t1`; `(t1, null)` is `null`.
  - `needsRefresh`: true at 59 minutes left, false at 61, false for `needs_reconnect`, false when the refresh token has ended.
  - `publicView` serialised contains neither `access_token_enc` nor `refresh_token_enc`; `reconnectSoon` true at 6 days left, false at 8.
  - model, with `pool.query` mocked: `consumeState` is one `UPDATE daraz.oauth_states ... used_at IS NULL AND expires_at >` filtered by state hash, tenant and user; `lockForRefresh` contains `FOR UPDATE SKIP LOCKED`; `remove` deletes the connection, its sign-in states and its jobs, all filtered by tenant and business; `findByBusiness` filters by both.
  - `DarazApiLogModel.record({ path: '/product/create', message: 'Create product failed #1', ... })` calls `pool.query` and resolves.
- [ ] **Step 2:** `npx jest --ci tests/daraz-connection-model.test.js` → FAIL.
- [ ] **Step 3:** Implement. `save` is `INSERT ... ON CONFLICT (business_uuid) DO UPDATE`, keeping the existing warehouse and buffer on reconnect.
- [ ] **Step 4:** → PASS.

### Task 5: Connection service

**Files:** Create `src/daraz/connectionService.js`; Test `tests/daraz-connection-service.test.js`.

**Consumes:** Tasks 1, 2, 4; `utils/auditLog.record`; `SafeQuery.transaction`.

**Produces:** `createConnectionService({ config, client, model, jobs, transaction, audit, now = () => new Date() })` with:
- `startConnect({ scope, userId, termsVersion })` → `{ authorizeUrl }`
- `completeConnect({ tenantUuid, userId, code, state })` → public view plus `businessUuid`
- `getStatus(scope)` → `{ enabled: true, termsVersion: 'draft-1', connection }`
- `updateSettings(scope, { warehouseUuid, stockBuffer })` → public view
- `disconnect(scope, userId)` → `{ disconnected: true }`
- `refreshConnection(connectionUuid)` → `'refreshed' | 'skipped' | 'needs_reconnect'`; throws on any other failure, **after** the error is committed
- `enqueueDueRefreshes()` → number enqueued, through `jobs.enqueue({ kind: 'daraz.refresh_token', businessUuid, payload: { connectionUuid }, dedupeKey: 'refresh:<uuid>' })` (the real `jobs` model arrives in Task 7; Task 6 builds the service without it)

Errors carry `statusCode` and `code`: `DARAZ_TERMS_REQUIRED` 400, `DARAZ_STATE_INVALID` 400, `DARAZ_SELLER_IN_USE` 409, `DARAZ_DIFFERENT_SELLER` 409, `DARAZ_NOT_CONNECTED` 404, `DARAZ_BAD_SETTINGS` 400.

- [ ] **Step 1: Write the failing tests** with fake client, model and a `transaction` that calls its callback with a fake client:
  - `startConnect` refuses a terms version other than `draft-1`; otherwise stores only the SHA-256 of a 32-byte random state, expiring in 30 minutes, and the URL carries the plain state.
  - `completeConnect` calls `/auth/token/create` with `code` then `/seller/get`; saves encrypted tokens (decrypting gives the originals), the primary warehouse, the terms fields; writes audit action `daraz.connect`; uses the **business stored with the state**.
  - second completion with the same state, an expired state, or another user → `DARAZ_STATE_INVALID` and no Daraz call (Review Focus 1, 5).
  - a unique violation on `ux_daraz_connections_seller` → `DARAZ_SELLER_IN_USE` (Review Focus 3).
  - business already connected to another `seller_id` → `DARAZ_DIFFERENT_SELLER`, nothing saved.
  - `refreshConnection`: success saves new tokens and the earlier refresh expiry; row not locked or not due → `'skipped'`; error with `authFailed` → status `needs_reconnect`; refresh token ended or absent and access expired → `needs_reconnect` without calling Daraz; `IncompleteSignature`, a retryable error, or a stored token that cannot be decrypted → error recorded, status stays `active`, promise rejects (Review Focus 2, 4).
  - `updateSettings` refuses a warehouse of another business, and a buffer that is not an integer from 0 to 100000.
  - `disconnect` removes the row and writes `daraz.disconnect`; unconnected → `DARAZ_NOT_CONNECTED`.
- [ ] **Step 2:** `npx jest --ci tests/daraz-connection-service.test.js` → FAIL.
- [ ] **Step 3:** Implement. Check the existing connection's `seller_id` inside the saving transaction. `refreshConnection` holds the row lock while calling `/auth/token/refresh`, so two workers never spend one refresh token.
- [ ] **Step 4:** → PASS.

### Task 6: API routes

**Files:** Create `src/controllers/darazController.js`, `src/routes/darazRoutes.js`; Modify `src/routes/index.js`; Test `tests/daraz-routes.test.js`.

**Consumes:** service of Task 5; `TenantContext.resolveScope`; `ownerOnly` exported by `controllers/kycDocumentController` (import only).

**Produces:** mounted as `router.use('/daraz', requireFeature('daraz'), require('./darazRoutes'));`, all routes `ownerOnly`, responses `{ success: true, data }`:

| Method and path | Body | Service call |
|---|---|---|
| `GET /status` | | `getStatus` |
| `POST /connect/start` | `terms_version` | `startConnect` |
| `POST /connect/complete` | `code`, `state` | `completeConnect` |
| `PATCH /settings` | `warehouse_uuid`, `stock_buffer` | `updateSettings` |
| `DELETE /connection` | | `disconnect` |

- [ ] **Step 1: Write the failing tests** (set up auth, plan and scope spies as in `tests/marketplace-s9-kyc.test.js`): no token → 401; plan without `daraz` → 403 `PLAN_FEATURE_REQUIRED`; a staff member → 403; `DARAZ_ENABLED` unset → `/status` 200 `{ enabled: false }` and the other four 503 `DARAZ_DISABLED`; enabled but incomplete settings → 503 `DARAZ_NOT_CONFIGURED` whose body names no secret values; a service error returns its `statusCode` and `code`; `complete` passes the tenant and user from the session, never from the body; missing `code` or `state` → 400.
- [ ] **Step 2:** `npx jest --ci tests/daraz-routes.test.js` → FAIL.
- [ ] **Step 3:** Implement. Build config and service lazily per process so tests can set the environment; nothing in `app.js` or `index.js` changes.
- [ ] **Step 4:** → PASS; then `npx jest --ci tests/default-deny.test.js` → PASS.

### Task 7: Job queue and worker

**Files:** Create `src/models/DarazJobModel.js`, `src/daraz/jobRunner.js`, `src/worker.js`; Modify `package.json` (`"worker": "node src/worker.js"`); Test `tests/daraz-jobs.test.js`.

**Produces:**
- `DarazJobModel.enqueue({ kind, businessUuid, payload, dedupeKey, runAt })` → boolean; `claimNext(now)` → job or null; `complete(id)`; `fail(id, { message, retryAt })` (`retryAt` null means `failed`); `requeueStale(before)`.
- `backoffMs(attempts)` → minutes 1, 2, 4, 8, 16 … capped at 60.
- `runOnce({ jobs, handlers, now, log })` → `'idle' | 'done' | 'retry' | 'failed'`.
- `startWorker({ config, jobs, service, setIntervalFn })` → `{ stop(): Promise<void> }`.

- [ ] **Step 1: Write the failing tests:** `enqueue` uses `ON CONFLICT DO NOTHING` and returns false when nothing was inserted; `claimNext` is one statement with `FOR UPDATE SKIP LOCKED` that sets `running`, `locked_at` and increments `attempts`; `backoffMs(1)` = 60000, `backoffMs(10)` = 3600000; `runOnce` completes a good job, schedules a retry for a throwing one, marks `failed` at `max_attempts` and for an unknown kind; a handler throwing a decrypt error leaves the next job runnable (Review Focus 4); `startWorker` throws naming the missing settings when config is not ready, scans for refreshes at start and every 10 minutes, never runs two polls at once, and `stop` waits for the running job.
- [ ] **Step 2:** `npx jest --ci tests/daraz-jobs.test.js` → FAIL.
- [ ] **Step 3:** Implement. `worker.js` loads `dotenv`, builds the same service as the routes (client `logCall` = `DarazApiLogModel.record`), registers `'daraz.refresh_token'` → `refreshConnection(payload.connectionUuid)`, closes the pool on `SIGTERM`/`SIGINT`, and starts only when run directly.
- [ ] **Step 4:** → PASS; then the whole backend suite `npx jest --ci` → PASS.

### Task 8: ERP screens

**Files:**
- Create (under `business-frontend/src/`): `daraz/DarazPage.js`, `daraz/DarazCallbackPage.js`, `daraz/__tests__/darazPage.test.js`.
- Modify: `services/ErpApiService.js` (`darazApi`), `pages/inventory/InventoryDashboard.js` (menu item `Daraz বিক্রয়`, routes `/daraz` and `/daraz/callback` inside `PlanGate feature="daraz"`; menu item only when `process.env.REACT_APP_DARAZ_ENABLED === 'true'`), `config/plans.js` (`'daraz'` in `DOKANDAR_FEATURES`), `config/packs.js` (core list), `config/planFeatures.js` (`FEATURE_LABELS.daraz = 'Daraz বিক্রয়'`; not in `MENU_FEATURES` until go-live).

**Produces:** `darazApi = { getStatus(), connectStart(termsVersion), connectComplete(code, state), updateSettings({ warehouse_uuid, stock_buffer }), disconnect() }`; `DarazPage({ api = darazApi, inventory, redirect })`; `DarazCallbackPage({ api = darazApi })`.

Terms text shown with a checkbox (draft until a lawyer approves it):

> এই সেবা দিতে আমার Daraz সেলার অ্যাকাউন্টের তথ্য (পণ্য, দাম, স্টক, অর্ডার ও পেমেন্ট) ব্যবহারের অনুমতি আমি Grameen Business-কে দিচ্ছি। আমি Daraz Open Platform-এর শর্ত মেনে চলব। Daraz এই শর্ত আমার ওপর প্রয়োগ করতে পারবে, এবং শর্ত ভাঙলে বা Daraz নির্দেশ দিলে আমার ব্যবহার বন্ধ হবে। আমি যেকোনো সময় সংযোগ বিচ্ছিন্ন করতে পারি।

- [ ] **Step 1: Write the failing tests:** disabled status shows "শীঘ্রই আসছে" and no connect button; the connect button is disabled until the checkbox is ticked, then calls `connectStart('draft-1')` and `redirect(authorizeUrl)`; a connected status shows shop name and warehouse and buffer fields that save; `needs_reconnect` shows a reconnect button; `reconnectSoon` shows a warning with the date; `lastError` is shown; disconnect asks for confirmation before calling; the callback page, rendered in `React.StrictMode` with `?code=c&state=s`, calls `connectComplete` exactly once and shows success; without `code` or `state` it makes no call and links back; a server error shows its message and a "start again" link. Add to the existing plan tests that `dokandar` includes `daraz` and `vendor_free` does not.
- [ ] **Step 2:** ERP test command on `src/daraz src/config` → FAIL.
- [ ] **Step 3:** Implement, following `marketplace/MarketplaceListingsPage.js`; warehouses come from the existing `listWarehouses` call.
- [ ] **Step 4:** → PASS; ESLint clean on touched files.

### Task 9: Run settings, real checks, handover

**Files:** Modify `business-backend/env.example`, `business-backend/docker-compose.staging.yml`, `business-backend/STAGING_DEPLOYMENT.md` (only once the R2 row is Done or its owner agrees); `business-frontend/docs/agent-worklog.md`.

- [ ] **Step 1:** Add to `env.example`, commented, with no real values: `DARAZ_ENABLED`, `DARAZ_APP_KEY`, `DARAZ_APP_SECRET`, `DARAZ_REDIRECT_URI` (the ERP's `/business/dashboard/daraz/callback`), `DARAZ_TOKEN_KEY` (with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`), `DARAZ_API_BASE`, `DARAZ_AUTH_API_BASE`.
- [ ] **Step 2:** Add a `worker` service to the staging compose file: same image, env and networks as `app`, `command: ["node", "src/worker.js"]`, no ports. Document that the token key must be backed up: without it every vendor reconnects.
- [ ] **Step 3:** Real-schema check in a rolled-back transaction: apply 039 twice, then run every statement of the three models once. Expected: no SQL error, plan rows show `daraz`, row counts unchanged after rollback.
- [ ] **Step 4:** With the owner's OK, run `npm run db:migrate` (it also re-runs the taxonomy seed), set `DARAZ_ENABLED=true` locally with a throwaway key, and browser-check the page: terms, disabled and error states, no console errors.
- [ ] **Step 5 (needs phase 0: app key and test account):** connect the test seller; confirm and write into the spec §9: token response fields and lifetimes, which base URL serves `/auth/*`, whether `state` is returned, whether a localhost return address is accepted, the refresh failure code, and form-encoded `POST`. Then set `access_expires_at` into the refresh window and watch the worker refresh it. Until this passes, report phase 1 as **built, not verified against Daraz**.
- [ ] **Step 6:** Move the worklog row to Done with the test counts and what was not checked.

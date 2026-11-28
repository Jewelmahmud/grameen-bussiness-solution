# R2 File Storage and Staging Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move all vendor files of the Grameen Business backend to Cloudflare R2, then deploy the backend with this PC's data to `https://app.grameenbazaar.com`.

**Architecture:** One storage module with a `local` driver (development, tests) and an `r2` driver, used by record attachments, category images, new product images and new verification files. Uploads pass through the backend; public images live in a public bucket, documents in a private one. Staging runs the API and PostgreSQL 17 in containers beside the auth server.

**Tech Stack:** Node 20, Express, PostgreSQL 17, `@aws-sdk/client-s3`, `sharp`, `multer`, Jest + Supertest, Docker Compose.

**Spec:** `business-frontend/docs/superpowers/specs/2026-11-28-r2-storage-staging-design.md` (read it with this plan).

All paths are relative to `business-backend/` unless they start with `business-frontend/`.

## Global Constraints

- Test first. Jest tests mock the database (`jest.mock('../src/config/database', () => require('./helpers/noDb'))`) and never use the network; `.env` points to a real database.
- **No commit and no `git add` unless the owner asks.** Each task ends with `npx jest --ci` instead of a commit.
- Never change the local database `dokan_db`, except `npm run db:migrate` after the owner says yes. Check new SQL in a rolled-back transaction.
- Migrations are additive and safe to run twice (`IF NOT EXISTS`; no `DROP`, `TRUNCATE`, `DELETE FROM`). Numbers below are 035-038; if another session took one, use the next free number.
- Upload rules: type read from the first bytes (`sniffType`), 5 MB per file, one file per request.
- User-facing error texts are Bangla and never contain provider or SQL details.
- Buckets: `grameen-business-staging-public` (domain `media.grameenbazaar.com`), `grameen-business-staging-private` (no domain). `r2.dev` off on both.
- Keys: `products/<tenant_uuid>/<shop folder>/<uuid>.<ext>`, `platform/categories/<uuid>.<ext>`, `documents/<owner folder>/<shop folder>/{verification|records}/<uuid>.<ext>`.
- The owner's name never appears in the public bucket.
- Settings: `STORAGE_DRIVER`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_BUCKET`, `R2_PRIVATE_BUCKET`, `R2_PUBLIC_BASE_URL`.
- Claude never types or stores real secrets; the owner enters them.

## Review Focus

1. Staff tied to shop A adds or removes images of shop B's product: refused with 403 (Task 5).
2. A 40-character Bangla shop name: the percent-encoded image URL still fits `VARCHAR(500)` (Task 2).
3. A verified shop resubmits its numbers, then deletes the files that were verified: they disappear for the vendor but admins still see them (Task 6).
4. A file with valid first bytes that is corrupt or enormous in pixels: 400, nothing stored (Task 5).
5. Re-linking run twice, or after someone already signed in on staging: it stops and changes nothing (Task 7).

## Before Task 1

- [ ] Read `business-frontend/docs/agent-worklog.md`. On 2026-11-28 an active storefront session claimed `src/app.js`, `env.example`, `publicRoutes.js` and auth files. Check whether it is still running; if it is, ask the owner before touching `app.js` or `env.example`.
- [ ] Add an Active row to the work log claiming this plan's files.
- [ ] Run `npx jest --ci` and record the baseline counts.

---

### Task 1: Storage module

**Files:**
- Create: `src/storage/{index,errors,config,localDriver,r2Driver}.js`
- Modify: `src/app.js` (static `/uploads`), `src/index.js`, `env.example`, `package.json`, `.gitignore` (add `local_storage/`)
- Test: `tests/storage.test.js`

**Interfaces (produces):**
- `index.js`: `PUBLIC = 'public'`, `PRIVATE = 'private'`, `getStorage()` (built once from `process.env`), `resetStorage()` (tests).
- Driver: `put(visibility, key, buffer, contentType): Promise<void>`, `get(visibility, key): Promise<Buffer>`, `remove(visibility, key): Promise<void>` (missing object is not an error), `publicUrl(key): string`.
- `errors.js`: `unavailable(cause)` → `statusCode 502`, message `ফাইল সংরক্ষণ সেবায় সমস্যা হয়েছে, একটু পরে আবার চেষ্টা করুন`; `notFound()` → 404, `ফাইল পাওয়া যায়নি`.
- `config.js`: `assertStorageConfig(env = process.env): void`.
- `createLocalDriver(env)`, `createR2Driver(env, client?)`.

- [ ] **Step 1:** `npm install @aws-sdk/client-s3 sharp`
- [ ] **Step 2: Write the failing tests** (temp folders in `UPLOAD_LOCAL_PATH` and `ATTACHMENTS_PATH`):

```js
describe('startup settings', () => {
  const r2 = { STORAGE_DRIVER: 'r2', R2_ACCOUNT_ID: 'acc', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 's',
    R2_PUBLIC_BUCKET: 'pub', R2_PRIVATE_BUCKET: 'priv', R2_PUBLIC_BASE_URL: 'https://media.example.test' };
  it.each(['staging', 'production'])('%s needs r2', (NODE_ENV) => {
    expect(() => assertStorageConfig({ NODE_ENV })).toThrow(/STORAGE_DRIVER/);
    expect(() => assertStorageConfig({ NODE_ENV, ...r2 })).not.toThrow();
  });
  it.each(Object.keys(r2).slice(1))('r2 without %s is refused, naming it', (name) => {
    expect(() => assertStorageConfig({ ...r2, [name]: '' })).toThrow(name);
  });
  it('development may use local', () => expect(() => assertStorageConfig({ NODE_ENV: 'development' })).not.toThrow());
});
```

  `local driver`: put/get round-trips per visibility into the two folders; `get` of a missing key rejects with 404; `remove` twice resolves; keys `../x`, `/x`, `a/../../x` reject with 400 and write nothing; a private root inside the public root throws `/outside/`; `publicUrl('products/a b/ক.jpg')` with `BACKEND_URL=http://localhost:3040/` equals `http://localhost:3040/uploads/products/a%20b/%E0%A6%95.jpg`.

  `r2 driver` with `client = { send: jest.fn() }`: public put sends `PutObjectCommand` input `{ Bucket: 'pub', Key, Body, ContentType: 'image/png', CacheControl: 'public, max-age=31536000, immutable' }`; private put uses `Bucket: 'priv'` and no `CacheControl`; `get` returns a Buffer from `Body.transformToByteArray()`; an error named `NoSuchKey` → 404; any other error → 502 whose message does not contain the original text; `publicUrl` prefixes `R2_PUBLIC_BASE_URL` and encodes each key segment.

  App: with the local driver, `GET /uploads/<key>` serves a public object with `Cross-Origin-Resource-Policy: cross-origin`; a private object is not served.
- [ ] **Step 3:** `npx jest --ci tests/storage.test.js` → FAIL (modules missing).
- [ ] **Step 4: Implement.** Local roots default to `local_storage/public` and `private_uploads`. R2 client: region `auto`, endpoint `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, `requestHandler: { connectionTimeout: 5000, requestTimeout: 15000 }`. `src/index.js` calls `assertStorageConfig()` before `listen`. `env.example`: replace the `UPLOAD_*` and `S3_*` block with the new settings (keep `UPLOAD_LOCAL_PATH` and `ATTACHMENTS_PATH` as local-driver folders; leave `UPLOAD_LOCAL_PATH` empty).
- [ ] **Step 5:** `npx jest --ci` → all pass, baseline plus new.

---

### Task 2: Folder names and keys

**Files:**
- Create: `src/storage/folderNames.js`, `src/storage/storageFolders.js`, `schemas/migrations/035_storage_folders.sql`
- Test: `tests/storage-folders.test.js`

**Interfaces:**
- Consumes: `getStorage().publicUrl`.
- Produces (`folderNames.js`, pure): `folderName(name, uuid, fallback): string`; `productImageKey({ tenantUuid, shopFolder, extension })`; `categoryImageKey(extension)`; `documentKey({ ownerFolder, shopFolder, area, fileName })`, `area` = `'verification' | 'records'`.
- Produces: `StorageFolders.forShop(tenantUuid, businessUuid): Promise<{ ownerFolder, shopFolder }>`.

- [ ] **Step 1: Failing tests.**

```js
const ID = 'a1b2c3d4-1111-4111-8111-111111111111';
it.each([
  ['Rahim Store', 'rahim-store-a1b2c3d4'],
  ['রহিম স্টোর', 'রহিম-স্টোর-a1b2c3d4'],
  ['../A & B / C.', 'a-b-c-a1b2c3d4'],
  ['  Shop__No  ৫ ', 'shop-no-৫-a1b2c3d4'],
  ['*** ৳', 'shop-a1b2c3d4'],
  [null, 'shop-a1b2c3d4'],
])('%s', (name, folder) => expect(folderName(name, ID, 'shop')).toBe(folder));

it('keeps the name part to 40 characters and the public URL within the column', () => {
  const shopFolder = folderName('ক'.repeat(90), ID, 'shop');
  expect([...shopFolder].length).toBe(40 + 9);
  process.env.STORAGE_DRIVER = 'r2'; // with the other R2 settings, base https://media.grameenbazaar.com
  const url = getStorage().publicUrl(productImageKey({ tenantUuid: ID, shopFolder, extension: 'webp' }));
  expect(url.length).toBeLessThanOrEqual(500);
});
```

  Also: composed and decomposed Unicode input give the same folder; keys match `^products/<ID>/<shop>/[0-9a-f-]{36}\.jpg$`, `^platform/categories/…`, `^documents/<owner>/<shop>/records/<fileName>$`.

  `forShop` with `pool.connect` → `fakeClient`: returns the saved row without inserting; otherwise takes `pg_advisory_xact_lock(hashtext($1))` with `core.storage_folders:<tenant>`, reuses the `owner_folder` of another shop of the tenant, else builds it from `first_name last_name` (`core.tenants.user_id` → `core.user_cache`), fallback `owner-<8>`; shop folder from `business.businesses.business_name`; unknown business → 404 and no insert.

  Migration 035: contains `CREATE TABLE IF NOT EXISTS core.storage_folders`; no `\bDROP\b|\bTRUNCATE\b|\bDELETE FROM\b`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3: Implement.** Name part: NFC, lower-case, spaces and `_` to `-`, keep `a-z 0-9 -` and letters, marks and digits of the Bangla block (U+0980-U+09FF), collapse and trim `-`, cut to 40 code points, trim again. Suffix: first 8 characters of the uuid. Table: `business_uuid UUID PRIMARY KEY REFERENCES business.businesses(business_uuid) ON DELETE CASCADE`, `tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE`, `owner_folder VARCHAR(80) NOT NULL`, `shop_folder VARCHAR(80) NOT NULL`, `created_at`; index on `tenant_uuid`. Use `SafeQuery.transaction`.
- [ ] **Step 4:** Run the migration SQL and the `forShop` queries against the local schema inside a transaction that is rolled back → no SQL error.
- [ ] **Step 5:** `npx jest --ci` → pass.

---

### Task 3: Record attachments in the private bucket

**Files:**
- Create: `schemas/migrations/036_attachment_storage_key.sql`, `src/utils/sendDownload.js`
- Modify: `src/models/AttachmentModel.js`, `src/controllers/attachmentController.js`, `src/routes/index.js` (comment)
- Test: `tests/attachments.test.js`

**Interfaces:**
- Consumes: `getStorage`, `PRIVATE`, `StorageFolders.forShop`, `documentKey`.
- Produces: `sendDownload(res, { file_name, mime_type }, buffer)` with the headers the controller sets today.

- [ ] **Step 1: Change the tests first.** `beforeEach` calls `resetStorage()` and mocks `StorageFolders.forShop` → `{ ownerFolder: 'karim-uddin-aaaaaaaa', shopFolder: 'rahim-store-b1111111' }`. Expected changes:
  - upload writes `<root>/documents/karim-uddin-aaaaaaaa/rahim-store-b1111111/records/<stored>`; insert params are the old nine plus that key as the tenth;
  - the list query and response contain neither `stored_name` nor `storage_key`;
  - download and delete use `row.storage_key`; a row without a key → 404;
  - a storage `put` that rejects → 502, no insert;
  - a failed insert still leaves no file;
  - remove the "never stores inside the public upload folder" test (Task 1 covers it);
  - migration 036 contains `ADD COLUMN IF NOT EXISTS storage_key VARCHAR(500)`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3: Implement.** Remove `storageRoot`, `folderOf` and `fs` use from the model. `stored_name` stays the random file name; `storage_key` is the full key. Order: put, insert (remove object on failure); delete row, then remove object and log a failure.
- [ ] **Step 4:** `SELECT count(*) FROM core.attachments` locally (read only) → `0`. If not 0, stop and tell the owner: those files need moving first.
- [ ] **Step 5:** `npx jest --ci` → pass.

---

### Task 4: Category images in the public bucket; remove the old upload service

**Files:**
- Create: `src/storage/categoryImage.js`, `src/middleware/singleFile.js`
- Modify: `src/controllers/moduleCategoryController.js`, `src/middleware/uploadMiddleware.js`
- Delete: `src/services/uploadService.js`
- Test: `tests/category-image.test.js`

**Interfaces:**
- Produces: `singleFile(field): RequestHandler` — memory storage, one file, `MAX_BYTES`, `defParamCharset: 'utf8'`; answers 400 `ফাইল ৫ এমবি-র বেশি হতে পারবে না` or `ফাইল আপলোড করা যায়নি`.
- Produces: `storeCategoryImage(buffer): Promise<string>` (the public URL).

- [ ] **Step 1: Failing tests** (admin bearer, `ModuleCategoryModel.create` mocked): POST `/api/v1/module-categories` with field `image` stores JPG, PNG, WebP and GIF under `platform/categories/` and passes the public URL as `image_url`; a program renamed `.png` sent as `image/png` → 400, nothing stored; 5 MB + 1 → 400; a storage failure → 502 and `create` not called; a non-admin → 403 and nothing stored.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3: Implement.** GIF is recognised in `categoryImage.js` (`GIF87a`/`GIF89a`); do not add it to `attachmentRules.TYPES`. The controller answers with `err.statusCode || 400`. `uploadCategoryImage` becomes `singleFile('image')`.
- [ ] **Step 4:** Search `src` for `UploadService` and `uploadService` → no result.
- [ ] **Step 5:** `npx jest --ci` → pass.

---

### Task 5: Product images

**Files:**
- Create: `schemas/migrations/037_product_image_storage.sql`, `src/storage/imageProcessing.js`, `src/models/ProductImageModel.js`, `src/controllers/productImageController.js`
- Modify: `src/routes/catalogRoutes.js`, `src/controllers/productController.js` (`deleteProduct`), `src/models/MarketplaceProductModel.js` (`getProduct`)
- Test: `tests/product-images.test.js`

**Interfaces:**
- `cleanProductImage(buffer): Promise<{ buffer, mimeType, extension }>`; throws 400 for anything but a readable JPG, PNG or WebP.
- `ProductImageModel`: `list(productUuid)`, `add(product, buffer, userId)`, `reorder(productUuid, imageIds)`, `remove(productUuid, imageId)`, `keysOf(productUuid)`, `purge(productUuid, keys)`; `product` = `{ productUuid, tenantUuid, businessUuid }`. An image is `{ image_id: string, image_url, display_order }`. `MAX_PER_PRODUCT = 8`.
- Routes: `GET|POST /products/:productUuid/images`, `PUT /products/:productUuid/images/order` (`{ image_ids }`), `DELETE /products/:productUuid/images/:imageId`; POST uses `singleFile('image')`.

- [ ] **Step 1: Failing tests for processing** (build inputs with `sharp`):

```js
it('removes metadata and applies the rotation', async () => {
  const photo = await sharp({ create: { width: 4, height: 2, channels: 3, background: '#f00' } })
    .jpeg().withExif({ IFD0: { Copyright: 'x' } }).withMetadata({ orientation: 6 }).toBuffer();
  const out = await cleanProductImage(photo);
  const meta = await sharp(out.buffer).metadata();
  expect([meta.width, meta.height, meta.exif, meta.orientation]).toEqual([2, 4, undefined, undefined]);
  expect(out).toMatchObject({ mimeType: 'image/jpeg', extension: 'jpg' });
});
```

  PNG stays PNG and WebP stays WebP at the same size; PDF and GIF → 400; JPG magic bytes followed by junk → 400; a PNG over 40,000,000 pixels → 400.
- [ ] **Step 2: Failing route tests** (mock `CatalogOwnership.ownerTenant` → `TENANT_A`, `TenantSettingsModel.getTenantUuidForUser`, `StorageFolders.forShop`; `pool.connect` → `fakeClient`):
  - upload → 201; object at `products/<TENANT_A>/<shop folder>/…`; row has URL, key, size, type, uploader, `display_order` = highest + 1;
  - after upload, reorder and delete, `primary_image_url` is set from `ORDER BY display_order, id LIMIT 1` with `updated_at = NOW()` (so it clears when none is left and desktop POS sync sees the change);
  - a 9th image → 400 `একটি পণ্যে সর্বোচ্চ ৮টি ছবি দেওয়া যায়`, nothing stored;
  - the count is repeated after `SELECT … FROM catalog.products … FOR UPDATE`; if it is full by then → 400 and the stored object is removed;
  - failed insert → object removed; storage failure → 502, no insert; corrupt file → 400, nothing stored;
  - reorder with a missing, extra or foreign id → 400, no update; delete of another product's image id → 404;
  - other tenant's product → 404; anonymous → 401; cashier may GET but POST → 403; manager may POST; **a member whose `business_uuid` differs from the product's → 403 for POST, PUT and DELETE**;
  - `DELETE /products/:productUuid` removes image rows and objects after the product delete; when that delete throws, nothing is removed.
  - Marketplace `getProduct` returns `images`: the uploaded URLs in order; with none, `[primary_image_url]`; with neither, `[]`.
  - Migration 037 adds `storage_key VARCHAR(500)`, `size_bytes INTEGER`, `mime_type VARCHAR(100)`, `uploaded_by_uuid UUID` with `ADD COLUMN IF NOT EXISTS`, and `CREATE INDEX IF NOT EXISTS` on `(product_uuid, display_order)`.
- [ ] **Step 3:** Run → FAIL.
- [ ] **Step 4: Implement.** `sharp(buffer, { limitInputPixels: 40_000_000 }).rotate().keepIccProfile()`, quality 92 for JPG and WebP; open animated WebP with `animated: true` and skip `rotate`. Order in `add`: count (fast refusal), clean, put, transaction (lock product, recount, insert, sync primary), remove object if the transaction fails.
- [ ] **Step 5:** Run the new SQL against the local schema in a rolled-back transaction. `npx jest --ci` → pass.

---

### Task 6: Verification (KYC) files

**Files:**
- Create: `schemas/migrations/038_kyc_documents.sql`, `src/marketplace/kycDocumentRules.js`, `src/models/KycDocumentModel.js`, `src/controllers/kycDocumentController.js`
- Modify: `src/routes/marketplaceSellerRoutes.js`, `src/routes/adminMarketplaceRoutes.js`, `src/models/MarketplaceSellerModel.js` (`reviewVendorKyc`), `tests/marketplace-s9-kyc.test.js` if its mocks need the new query
- Test: `tests/kyc-documents.test.js`

**Interfaces:**
- Consumes: `singleFile`, `sendDownload`, `sniffType`, `cleanName`, `StorageFolders`, `documentKey`.
- Rules: `KINDS = ['nid_front','nid_back','trade_licence','tin','other']`, `MAX_OTHER = 5`; `planUpload({ kind, status, current }) → { keep: uuid[], discard: uuid[], nextStatus: 'pending_verification' | null }`; `planDelete({ status, document }) → 'keep' | 'discard'` (throws 409).
- Model: `list(businessUuid, { admin })`, `upload(scope, { kind, buffer, originalName }, userId)`, `find(businessUuid, documentUuid, { admin })`, `read(row)`, `remove(scope, documentUuid)`, `markVerified(businessUuid)`.
- Routes: vendor `GET|POST /kyc/documents`, `GET /kyc/documents/:documentUuid/file`, `DELETE /kyc/documents/:documentUuid`; admin `GET /kyc/:businessUuid/documents` and `…/:documentUuid/file`.

- [ ] **Step 1: Failing rule tests.**

```js
const doc = (id, kind, extra = {}) => ({ document_uuid: id, kind, verified_at: null, ...extra });
it.each([[null], ['new'], ['pending_verification']])('status %s: a replaced file is discarded', (status) => {
  expect(planUpload({ kind: 'tin', status, current: [doc('1', 'tin')] })).toEqual({ keep: [], discard: ['1'], nextStatus: null });
});
it('verified: keeps the old file and asks for a new review', () => {
  expect(planUpload({ kind: 'tin', status: 'verified', current: [doc('1', 'tin')] }))
    .toEqual({ keep: ['1'], discard: [], nextStatus: 'pending_verification' });
});
it('suspended: keeps the old file and the status', () => {
  expect(planUpload({ kind: 'tin', status: 'suspended', current: [doc('1', 'tin')] }))
    .toEqual({ keep: ['1'], discard: [], nextStatus: null });
});
it('never discards a file that was once verified', () => {
  const old = doc('1', 'tin', { verified_at: '2026-11-01' });
  expect(planUpload({ kind: 'tin', status: 'pending_verification', current: [old] }).keep).toEqual(['1']);
  expect(planDelete({ status: 'pending_verification', document: old })).toBe('keep');
});
it.each(['verified', 'suspended'])('%s files cannot be deleted', (status) => {
  expect(() => planDelete({ status, document: doc('1', 'tin') })).toThrow(expect.objectContaining({ statusCode: 409 }));
});
```

  Also: unknown kind → 400; a sixth `other` → 400; `other` never replaces.
- [ ] **Step 2: Failing route tests.**
  - owner upload → 201 at `documents/<owner>/<shop>/verification/…`; response and lists never contain `storage_key`; EXE or 5 MB + 1 → 400, nothing stored;
  - replace discards the old object and row; "keep" sets `replaced_at = NOW()`; verified shop → `UPDATE marketplace.vendor_kyc SET verification_status = 'pending_verification'` in the same transaction;
  - failed transaction → new object removed, old one untouched;
  - vendor list and download filter `replaced_at IS NULL`; admin sees replaced files;
  - every query filters by `business_uuid`; another business's document → 404;
  - manager, cashier, accountant, staff and support roles → 403 on all four vendor routes; anonymous → 401; a plan without `marketplace` → 403;
  - admin routes: `admin` 200; vendor 403;
  - download: attachment disposition, `nosniff`, `private, no-store`;
  - review `verify` calls `markVerified` (`SET verified_at = NOW() … WHERE business_uuid = $1 AND replaced_at IS NULL`); `reject` and `suspend` do not;
  - migration 038: table `marketplace.kyc_documents`, a `CHECK` listing the five kinds, a partial unique index.
- [ ] **Step 3:** Run → FAIL.
- [ ] **Step 4: Implement.** Columns: `document_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid()`, `tenant_uuid`, `business_uuid` (FK to businesses, cascade), `kind VARCHAR(20)`, `file_name VARCHAR(200)`, `mime_type VARCHAR(100)`, `size_bytes INTEGER CHECK (size_bytes > 0)`, `storage_key VARCHAR(500) NOT NULL UNIQUE`, `uploaded_by_uuid`, `verified_at`, `replaced_at`, `created_at`. Index: `CREATE UNIQUE INDEX IF NOT EXISTS uq_kyc_documents_current ON marketplace.kyc_documents (business_uuid, kind) WHERE replaced_at IS NULL AND kind <> 'other'`. Upload and delete run in a transaction holding `pg_advisory_xact_lock(hashtext('marketplace.kyc_documents:<business>'))` and reading the status `FOR UPDATE`. Owner-only guard: `TenantContext.memberOf(req)` set, or not `Roles.canWriteTenant(req.user)` → 403.
- [ ] **Step 5:** Rolled-back SQL check on the local schema. `npx jest --ci` → pass.

---

### Task 7: Re-link accounts and count rows

**Files:**
- Create: `src/database/relink.js`, `src/database/rowCounts.js`
- Modify: `package.json` (`"db:relink"`, `"db:counts"`)
- Test: `tests/relink.test.js`

**Interfaces:**
- `relink({ client, mapping, apply = false }) → { columns: [{ table, column, rows }], leftovers: [{ table, column, rows }] }`; `mapping = { users: { oldUuid: newUuid }, companies: { oldUuid: newUuid } }`.
- CLI: `npm run db:relink -- <mapping.json> [--apply]` (dry run without `--apply`). `npm run db:counts` prints `schema.table<TAB>rows` for every base table, sorted.

- [ ] **Step 1: Failing tests** (`fakeClient`):
  - only columns of `table_type = 'BASE TABLE'` and `data_type = 'uuid'` are looked at (a view such as `core.api_users` is never updated);
  - a dry run sends no `UPDATE`, `BEGIN` or `SET`;
  - apply sends `BEGIN`, `SET LOCAL session_replication_role = 'replica'`, one `UPDATE … FROM unnest($1::uuid[], $2::uuid[])` per matching column, `COMMIT`;
  - an error in any update → `ROLLBACK`, rejected;
  - **a new user id already in `core.user_cache.user_uuid` or `core.tenants.user_id` → rejects with `/already present/i` before any update** (covers a second run and an early sign-in);
  - a value that is not a UUID, two old ids mapped to one new id, or a new id that is also an old id → rejected;
  - old ids found in `text`, `varchar`, `json`, `jsonb` or `uuid[]` columns are returned in `leftovers`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement.
- [ ] **Step 4:** Dry run on the local database with a made-up new id → lists over 30 columns for the two owner ids and the company id; changes nothing.
- [ ] **Step 5:** `npx jest --ci` → pass.

---

### Task 8: Deployment files

**Files:**
- Modify: `Dockerfile.staging`, `docker-compose.staging.yml`, `deploy-staging.ps1`, `.dockerignore`, `.gitignore`, `env.example`, `STAGING_DEPLOYMENT.md`
- Create: `docker-compose.rehearsal.yml`
- Test: `tests/deploy-files.test.js`

- [ ] **Step 1: Failing tests** reading the files as text:
  - Dockerfile copies `/app/schemas` and `/app/taxonomy` and sets `TAXONOMY_FILE=/app/taxonomy/bangladesh_erp_industry_taxonomy.json`;
  - compose: `postgres:17-alpine`; volume `postgres17_data`; the postgres service has no `ports:`; contains `${POSTGRES_PASSWORD:?`; no `dokan_password`; no `docker-entrypoint-initdb.d`; `timezone=Asia/Dhaka`; app port `127.0.0.1:3040:3040`; `NODE_ENV: staging`; `STORAGE_DRIVER: r2`; keeps `grameen-auth-staging_auth_network`;
  - deploy script mentions `bangladesh_erp_industry_taxonomy.json` and not `developments`;
  - `.dockerignore` lists `private_uploads`, `local_storage`, `*.local.json`, `*.tar`, `*.zip`; `.gitignore` lists `taxonomy/`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3: Implement.** The deploy script copies the taxonomy file into `taxonomy/` before `docker build` and no longer bundles a `database/` folder. Postgres setting: `command: ["postgres", "-c", "timezone=Asia/Dhaka"]`. Rehearsal override: container names `gb-rehearsal-postgres` and `gb-rehearsal-apis`, matching `DATABASE_URL`, `ports: !override ["127.0.0.1:3041:3040"]`, a non-external network `gb-rehearsal-auth`, `NODE_ENV: development`, `STORAGE_DRIVER: local`.
- [ ] **Step 4:** Rewrite `STAGING_DEPLOYMENT.md` with the steps of Tasks 9 to 11, replacing the empty-database and published-port instructions.
- [ ] **Step 5:** `npx jest --ci` → pass.

---

### Task 9: Rehearsal on this PC

Existing containers `dokan-apis` and `dokan-postgres` stay untouched: always pass `-p gb-rehearsal` and both compose files. Dump files hold personal data: keep them in a temp folder, never in git.

- [ ] Build with `.\deploy-staging.ps1 -KeepTar`. Expected: image built.
- [ ] `docker run --rm grameen-business-api:staging sh -c "ls schemas/migrations taxonomy && node -e \"require('sharp')\" && test ! -f .env && echo ok"` → ends with `ok`.
- [ ] `docker run --rm -e STORAGE_DRIVER= grameen-business-api:staging` → exits naming `STORAGE_DRIVER`.
- [ ] Dump the local database with PostgreSQL 17 `pg_dump -Fc --no-owner --no-privileges` (owner enters the password).
- [ ] Start only `postgres`, `pg_restore --no-owner --no-privileges --exit-on-error`, then `run --rm app npm run db:migrate` → 035-038 applied or already present.
- [ ] `db:counts` before and after migrate match the local counts (new tables are 0).
- [ ] `db:relink` with a sample mapping: dry run, `--apply`, then `--apply` again → second run refuses.
- [ ] Start `app`; `GET http://127.0.0.1:3041/health` → `healthy`.
- [ ] `docker compose -p gb-rehearsal -f docker-compose.staging.yml -f docker-compose.rehearsal.yml down -v` (removes only rehearsal containers and volume).

---

### Task 10: Cloudflare R2 (needs the owner's yes before creating anything)

**Files:** Create `src/storage/smoke.js`; `package.json` `"storage:smoke"`.

- [ ] Confirm the `grameenbazaar.com` zone is in the same Cloudflare account as the buckets. If not, stop and ask.
- [ ] After the owner's yes: create both buckets with a location near the server; connect `media.grameenbazaar.com` to the public one; leave `r2.dev` off and give the private bucket no domain.
- [ ] Owner creates an API token (Object Read & Write, those two buckets only) and keeps the secret.
- [ ] `smoke.js`: for each bucket put, get, compare and remove `smoke/<uuid>.txt`; fetch the public URL (expect 200 before removal); print `OK` or the failing step; exit code 1 on failure. If R2 rejects the SDK's checksums, set `requestChecksumCalculation` and `responseChecksumValidation` to `'WHEN_REQUIRED'` in `r2Driver.js` and cover it in `tests/storage.test.js`.
- [ ] Owner runs `npm run storage:smoke` with the real settings → `OK`.

---

### Task 11: Deploy to staging

**Stop and ask the owner first:**
- [ ] What goes into the image? The working folder holds much uncommitted work from several sessions. Recommended: finish or pause it, run all tests, commit, build from that commit.
- [ ] Does the owner run the server steps from the runbook, or give access?
- [ ] Owner provides `CORS_ORIGIN`, `FRONTEND_URL`, `GRAMEEN_BAZAAR_ID` (staging company id), SSLCommerz sandbox keys, preferably `GILAB_APPLICATION_ID` and `GILAB_CLIENT_SECRET`.

**Then:**
- [ ] Look at the server (read only): location, `docker version`, `docker ps -a`, `docker volume ls`, `docker network ls`, free disk, and what serves HTTPS for `auth.grameenbazaar.com`. Report before changing anything.
- [ ] If `dokan-*` containers or volumes exist: dump their database and keep the old volume. Never run `down -v` on the server.
- [ ] Create the owners' accounts on the staging auth server; note old and new user ids and company ids in `mapping.json` (not in git).
- [ ] Copy the zip; `docker load`; owner writes `.env`: the R2 settings, `BACKEND_URL=https://app.grameenbazaar.com`, the values above, and a database password from `openssl rand -hex 24` (hex has no characters that break `DATABASE_URL`).
- [ ] Start `postgres` only; restore a fresh dump; `db:migrate`; `db:counts` matches local; `db:relink` dry run, then `--apply`; `db:counts` unchanged; delete the dump and mapping from the server.
- [ ] Add the DNS record for `app.grameenbazaar.com`, configure HTTPS the same way as the auth server, set `TRUST_PROXY_HOPS`.
- [ ] Start `app`.
- [ ] Verify: `https://app.grameenbazaar.com/health` healthy; each owner signs in and sees shop, product and orders; upload a product image and open its `media.grameenbazaar.com` URL; upload a verification file, download it through the API, and get 401 without a token; `docker compose restart` and a redeploy keep data and files; ports 5432, 6040 and 3040 closed from outside.
- [ ] Update `business-frontend/docs/agent-worklog.md`: results, what was not verified, and the follow-ups in spec §10.

**Rollback:** stop the `app` container (the old setup and volumes are untouched); the local database was only read.

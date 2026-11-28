# R2 file storage and staging deployment (Grameen Business backend)

Date: 2026-11-28. Status: **approved by the owner on 2026-11-28**, including removal of photo metadata (§5.1).

Items marked **(call)** were filled in by Claude and can be changed. All paths are relative to
`business-backend/` unless they start with `business-frontend/`.

## 1. Intent

Deploy the backend to staging at `https://app.grameenbazaar.com`. Before that, vendor files must live in
Cloudflare R2 instead of on the server's disk.

### Goals

- Product images, vendor verification files, record attachments and category images are stored in R2.
- The backend runs on staging in its own container, with PostgreSQL in a container, on the same machine as
  the auth server.
- Staging starts with the data now in the owner's local database, and its owners can sign in and see it.

### Not in this work

- PostgreSQL from Cloudflare (dropped for now; revisit for production).
- Production, and emptying data for production.
- Screens in the ERP, storefront, desktop or mobile apps (see §10).
- Image resizing and thumbnails. Direct browser-to-R2 uploads.
- Profile avatars: they come from GiLab Auth.
- Uploads for shop logos and brand logos (they stay plain URL fields).

### Failure, even if it technically works

- A document can be opened through a public URL.
- A redeploy loses files or data.
- The staging database is reachable from the internet.
- A secret ends up in git or inside the image.
- The local database is changed.

## 2. How it works today

- `src/services/uploadService.js` saves images to local disk. Its S3 branch is untested and
  `@aws-sdk/client-s3` is not installed. Only module category images use it.
- `src/models/AttachmentModel.js` saves record attachments to `private_uploads/<tenant>/<business>/`.
- Products have `primary_image_url` (a text field). Table `catalog.product_images` exists and is unused.
  There is no product image upload.
- Vendor KYC (`marketplace.vendor_kyc`) holds numbers only. There is no file upload.
- The local database (PostgreSQL 17.4, 23 MB, migrations to `034_attachments`) has 2 tenants, 2 shops,
  1 product, 6 orders, and **no** images or attachments. So no existing file has to be moved.

## 3. Approaches

| Question | Options | Picked by the owner, and why |
|---|---|---|
| Database | (a) PlanetScale Postgres billed through Cloudflare: managed, backups, extra cost. (b) The Postgres container used today. | **(b)** for now. |
| Buckets | (a) Two buckets, one public and one private. (b) One private bucket, backend serves everything: slower images. A single bucket with a firewall rule hiding `documents/` was rejected: one wrong rule exposes NID scans. | **(a)** |
| Folders | (a) One folder per shop. (b) Owner, then shop. | **(b)**; easy to see everything one customer owns. |
| Upload path | (a) Through the backend: checks before storage, matches existing attachments, uses server bandwidth. (b) Direct to R2 with signed links: less server load, checks happen late, needs bucket CORS and cleanup. | **(a)** |

If Cloudflare Postgres is used later: `src/config/database.js` enables TLS only when
`NODE_ENV=production`, and its `statement_timeout` startup setting is likely to be rejected by
PlanetScale's pooled port.

## 4. Storage

### Buckets

| Bucket **(call: names)** | Access | Content |
|---|---|---|
| `grameen-business-staging-public` | custom domain `media.grameenbazaar.com`; `r2.dev` off | product and category images |
| `grameen-business-staging-private` | no domain, `r2.dev` off | documents |

One R2 API token with Object Read & Write, limited to these two buckets. The location is chosen to be near
the server. The custom domain needs the `grameenbazaar.com` zone in the same Cloudflare account as the
buckets; check this first.

### Object keys

```
public    products/<tenant_uuid>/<shop folder>/<random uuid>.<ext>
public    platform/categories/<random uuid>.<ext>
private   documents/<owner folder>/<shop folder>/verification/<random uuid>.<ext>
private   documents/<owner folder>/<shop folder>/records/<random uuid>.<ext>
```

- Owner folder: owner's name from `core.user_cache` (through `core.tenants.user_id`) + first 8 characters of
  `tenant_uuid`. Without a name: `owner-<8>`. Accounts have no business name of their own.
- Shop folder: `business_name` + first 8 characters of `business_uuid`. Without usable text: `shop-<8>`.
- Name part: Unicode NFC, Latin lower-cased, Bangla kept (letters, vowel signs, digits), spaces become `-`,
  everything else dropped, at most 40 characters.
- The public bucket never contains the owner's name. **(call)** it uses the full `tenant_uuid`.
- Folder names are fixed at the first upload and saved (new table, e.g. `core.storage_folders`). All shops
  of one tenant share one owner folder, even when two first uploads happen at once. Renaming never moves files.
- Every stored file also saves its full key, so nothing is ever rebuilt from names.

### Storage module

A small module (e.g. `src/storage/`) with `put`, `get`, `remove` and `publicUrl`, each told whether the
object is public or private. Two drivers:

- `r2`: `@aws-sdk/client-s3`, region `auto`, endpoint `https://<account id>.r2.cloudflarestorage.com`,
  with request timeouts.
- `local`: two folders on disk, public one served at `/uploads`. For development and tests.

Settings: `STORAGE_DRIVER`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_BUCKET`,
`R2_PRIVATE_BUCKET`, `R2_PUBLIC_BASE_URL`. **(call)** with `NODE_ENV` staging or production the server
refuses to start unless the driver is `r2` and every setting is present. The module replaces the old S3
branch and the `S3_*` settings.

Rules for every upload:

- Type is read from the file's first bytes (reuse `sniffType` in `src/attachments/attachmentRules.js`).
- 5 MB per file. One file per request.
- Public objects get their `Content-Type` and a long immutable cache header (keys are random).
- Store first, then write the database row; if the row fails, remove the object.
- Delete the row first, then the object; a failed object removal is logged.
- A storage failure leaves no row and returns a Bangla error message without provider details.

## 5. Features

### 5.1 Product images

Under `/api/v1/catalog/products/:productUuid/images`, inside the existing catalog login, ownership and
staff permission checks. **(call, added while planning)** a staff member tied to one shop cannot change
another shop's product images.

| Method | Does |
|---|---|
| `GET` | ordered list: id, url, order |
| `POST` (multipart `image`) | add one JPG, PNG or WebP |
| `PUT .../order` | set the order from a full list of ids |
| `DELETE .../:imageId` | remove one |

- At most 8 per product, also when requests arrive together.
- The first image's URL is written to `products.primary_image_url`; removing the last one clears it
  (the current update query uses `COALESCE` and cannot clear it). Storefront and desktop POS need no change.
- Setting `primary_image_url` by hand still works until images are uploaded or reordered. **(call)**
- `catalog.product_images` gains storage key, size, type and uploader columns.
- Deleting a product removes its image rows and objects, only after the product delete succeeded.
- **(call)** public `GET /marketplace/products/:productUuid` also returns `images` (ordered URLs).
- Phone photos often carry GPS location. Re-save each product image without metadata, same pixel size,
  rotation applied (library `sharp`). Confirmed by the owner.

### 5.2 Verification files

New table `marketplace.kyc_documents`. Kinds: `nid_front`, `nid_back`, `trade_licence`, `tin`, `other`.
PDF, JPG, PNG or WebP.

- Vendor: `GET`, `POST` (multipart `kind`, `file`), `GET .../:id/file`, `DELETE` under
  `/api/v1/marketplace-seller/kyc/documents`.
- Admin: list and download under `/api/v1/admin/marketplace/kyc/:businessUuid/documents`, with the same
  roles as the existing KYC review.
- **(call)** owner and platform admins only. Staff, including managers and cashiers, get 403.
- One current file per named kind: a new upload replaces it. Kind `other` holds up to 5; a sixth is refused.
- Status `verified`: files cannot be deleted; any upload sets `pending_verification`. The shop stays
  listed during the new review. **(call)**
- Status `suspended`: files cannot be deleted, uploads are allowed, the status does not change. **(call)**
- **(call)** a replaced file is kept (hidden from the vendor, visible to admins) when the shop was verified
  or suspended, or the file itself was once verified; otherwise it is deleted. Deleting a once-verified file
  hides it the same way. (Added while planning: resubmitting the KYC numbers moves a verified shop back to
  `pending_verification`, which would otherwise let the verified files be erased.)
- **(call)** documents are not yet required to submit KYC, so existing flows keep working.
- Downloads go through the backend, as an attachment, with `no-store`.

### 5.3 Record attachments

Same API and permissions. Files go to the private bucket; `core.attachments` gains a storage key column.
The disk code is removed. Check first that the database being deployed has no row without a key (the local
one has no attachments at all).

### 5.4 Category images

`moduleCategoryController` stores them in the public bucket under `platform/categories/`. GIF stays allowed
there.

## 6. Staging deployment

### Fix the deployment files

- `Dockerfile.staging` copies `src` and `json` only. It must also contain `schemas/` and the taxonomy file
  (`../bangladesh_erp_industry_taxonomy.json`, outside the build folder; the build script copies it in and
  `TAXONOMY_FILE` points to it), otherwise migrations and seeding cannot run in the container.
- `deploy-staging.ps1` looks for the schema in a folder that does not exist (`developments/sql`).
- `docker-compose.staging.yml`: `postgres:17-alpine` (the data comes from 17.4) with a **new** volume name;
  no published database port; a strong password with no default; no schema scripts on first start; API port
  bound for the reverse proxy only; keep the auth network and `AUTH_SERVER=LOCAL`; keep `NODE_ENV=staging`.
- `env.example` and `STAGING_DEPLOYMENT.md` describe the new settings and steps.

### Look at the server before changing it

The server has not been seen. Record: location; Docker version; any existing `dokan-*` containers and volumes
(back up, never delete); how HTTPS reaches `auth.grameenbazaar.com` (nginx, Caddy, Traefik or a tunnel) and
use the same way for `app.grameenbazaar.com`; free disk space.

### Address and settings

- DNS record for `app.grameenbazaar.com` in Cloudflare (none found today).
- `TRUST_PROXY_HOPS` matched to the real proxy chain. `BACKEND_URL=https://app.grameenbazaar.com`.
- The image reaches the server as today (zip file and `scp`). **(call)** server steps are written as a
  runbook that the owner runs, unless the owner gives access.
- Needed from the owner: `CORS_ORIGIN` (staging front-end addresses), `FRONTEND_URL`, `GRAMEEN_BAZAAR_ID`
  (the company id on the staging auth server), SSLCommerz sandbox keys, R2 token, and preferably `GILAB_APPLICATION_ID` and `GILAB_CLIENT_SECRET` (without them all users
  share one failed-login limit on GiLab). The owner types secrets on the server.
- With `NODE_ENV=staging` the API also accepts browser calls from any `localhost` port. Accepted for staging.
  **(call)**
- **(call)** set the staging database time zone to `Asia/Dhaka`. Old local records were written in the PC's
  zone and may show a few hours off.

### What gets deployed

The image is built from the working folder, which holds a large amount of uncommitted work from several
sessions, including an active storefront session that claims `app.js`, `publicRoutes.js`, `env.example` and
auth files (`business-frontend/docs/agent-worklog.md`). **Before the build, the owner decides what is in it.**
Recommendation: finish or pause that work, run all tests, commit, and build from that commit.

## 7. Moving the data

1. The owners' accounts exist on the staging auth server. Do this, and step 5, **before** anyone signs in to
   the staging app, so no second empty account is created.
2. Count rows per table locally (read only). Dump with PostgreSQL 17 `pg_dump`, custom format. The old
   `dokan_db.dump` (February) is not used.
3. Restore into the empty staging database.
4. Run `npm run db:migrate` in the container.
5. Re-link accounts. A script takes a mapping file (old to new user ids, and old to new GiLab company id) and
   updates every matching `uuid` column of **base tables** (not views) in one transaction. Today the two
   owners' ids and the company id appear in over 30 columns, so the script discovers columns instead of
   listing them. It has a dry run with counts, stops if a new id already exists where it must be unique, and
   reports old ids found inside text or JSON. Ids without a mapping stay as history. The mapping file is not
   committed.
6. Check: row counts match; each owner signs in and sees their shop, product and orders.

Rollback: the local database is only read; staging can be dropped and restored again.

## 8. Testing

- Test first. Jest tests mock the database and the storage driver; no network.
- Cover: folder naming (Bangla, empty, long, same names), key layout, every upload rule, each route's login,
  ownership, plan and staff checks, image limit and primary image, KYC status rules, store/row failure
  order, startup settings check, re-link script, additive and repeatable migrations.
- New SQL checked against the real local schema inside a rolled-back transaction.
- Before the server: build the image, start the compose file locally with a scratch database, restore a dump,
  migrate, re-link with sample ids.
- On staging: health; sign-in; upload a product image and open its public URL; upload a document and confirm
  it opens only through the API with permission; restart and redeploy and confirm data and files remain;
  confirm the database port is closed from outside.

## 9. Constraints

- No commit and no extra database change without the owner asking.
- Claim files in the work log before editing; do not edit files another active session claims.
- Migrations are additive and safe to run twice.

## 10. Left to the builder, and follow-ups

Builder's choice: module and table layout, exact column names, error texts, test file layout.

Follow-ups, outside this work:

- ERP screens for product images and verification files. Until then these uploads work only through the API.
- Automatic database backups.
- Existing issues found while reading: staff with catalog read can see the shop's NID number and payout
  account through `GET /marketplace-seller/kyc`; a suspended vendor can resubmit KYC and move back to
  `pending_verification`.
- Files of a deleted shop or tenant stay in R2.

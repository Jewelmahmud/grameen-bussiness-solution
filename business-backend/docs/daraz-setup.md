# Daraz connection: run settings and go-live (phase 1)

State on 2026-11-29: **built, not verified against Daraz.** Migration 039 and the Daraz SQL passed a check on the
local database inside a rolled-back transaction, so nothing from it is applied. No call has been made to Daraz.

Design: `business-frontend/docs/superpowers/specs/2026-11-29-daraz-integration-design.md`.

The snippets below are for the owner to paste. `env.example`, the compose files and `STAGING_DEPLOYMENT.md` have
not been changed.

## Rules

- **Staging and development connect only the Daraz test account.** No real seller outside production.
- `DARAZ_APP_SECRET` and `DARAZ_TOKEN_KEY` stay in the server environment. Never commit them, log them or send
  them in a message. Never put them in the ERP build.
- The integration is off unless `DARAZ_ENABLED` is exactly `true`.
- Connecting and settings need a plan with the `daraz` feature. `GET /api/v1/daraz/status` and
  `DELETE /api/v1/daraz/connection` need only the signed-in owner and work also while Daraz is off or incompletely
  set up, so a vendor can always disconnect.

## 1. Server settings

For `env.example` (placeholders only). The real values go in the backend's `.env`.

```bash
# --- Daraz marketplace connection (docs/daraz-setup.md) ---
# Off unless exactly "true".
# DARAZ_ENABLED=false
# App key and app secret from the Daraz Open Platform console.
# DARAZ_APP_KEY=
# DARAZ_APP_SECRET=
# The ERP page Daraz returns the vendor to. Must match the callback address registered for the app.
# DARAZ_REDIRECT_URI=https://<erp-host>/business/dashboard/daraz/callback
# Encrypts the stored Daraz tokens: 32 random bytes in base64. Back it up. Make one with:
#   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
# DARAZ_TOKEN_KEY=
# Optional. Unset means https://api.daraz.com.bd/rest
# DARAZ_API_BASE=
# Optional base address for the /auth/* calls only. Unset means the same as DARAZ_API_BASE.
# DARAZ_AUTH_API_BASE=
# Optional address of the Daraz sign-in page. Unset means https://api.daraz.com.bd/oauth/authorize
# DARAZ_AUTH_URL=
```

With `DARAZ_ENABLED=true`, the four settings `DARAZ_APP_KEY`, `DARAZ_APP_SECRET`, `DARAZ_REDIRECT_URI` and
`DARAZ_TOKEN_KEY` are all required. If one is missing (or the key is not 32 bytes of base64), the connect and
settings routes answer 503 `DARAZ_NOT_CONFIGURED`, status answers `enabled: false`, and the worker does not start.

### The token key

- Make a separate key for each environment with the command above.
- **Back it up** somewhere other than the server and the database backups, for example a password manager.
- Without the same key the stored tokens cannot be read: **every vendor has to connect again.** The same happens
  if the key is changed; there is no key rotation yet.

## 2. ERP build setting

```bash
# Shows the "Daraz বিক্রয়" menu item. Set only at go-live: remove the "#" then.
# REACT_APP_DARAZ_ENABLED=true
```

It is read when the ERP is built, so the ERP must be rebuilt after setting it. It only shows the menu item: before
go-live the test-account checks can open `/business/dashboard/daraz` directly. Whether the connection works is
decided by the server settings.

## 3. Worker

The worker refreshes tokens. It is a second process from the same code.

On a development PC, in `business-backend`: `npm run worker`.

### Staging compose service

Paste under `services:` in `docker-compose.staging.yml`, beside `app`. The `environment` block is a copy of the
one in `app` (2026-11-29): keep the two the same.

```yaml
  # Daraz background jobs. Behind a profile: it exits with code 1 when Daraz is off or incompletely set up.
  worker:
    profiles: ["daraz"]
    image: grameen-business-api:staging
    container_name: dokan-daraz-worker
    command: ["node", "src/worker.js"]
    # A token refresh can outlast Docker's default 10 s; a kill then can lose a newly issued token
    stop_grace_period: 30s
    mem_limit: 512m
    env_file:
      - .env
    environment:
      NODE_ENV: staging
      PORT: 3040
      STORAGE_DRIVER: r2
      # Use container name so we always hit dokan DB (app is on 2 networks; "postgres" can resolve to auth stack's DB)
      DATABASE_URL: postgresql://${POSTGRES_USER:-dokan_user}:${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}@dokan-postgres:5432/${POSTGRES_DB:-dokan_db}
      POSTGRES_HOST: dokan-postgres
      POSTGRES_PORT: 5432
      POSTGRES_USER: ${POSTGRES_USER:-dokan_user}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}
      POSTGRES_DB: ${POSTGRES_DB:-dokan_db}
      # Auth server: LOCAL = same-machine auth container (auth_network); STAGING/PROD = external URL
      AUTH_SERVER: ${AUTH_SERVER:-LOCAL}
      AUTH_SERVER_URL_STAGING: ${AUTH_SERVER_URL_STAGING:-https://auth.grameenbazaar.com}
      AUTH_SERVER_URL_PROD: ${AUTH_SERVER_URL_PROD:-https://auth.grameenbazaar.com}
      AUTH_SERVER_URL_LOCAL: ${AUTH_SERVER_URL_LOCAL:-http://auth_server:5001}
      AUTH_SERVER_INSECURE_SSL: ${AUTH_SERVER_INSECURE_SSL:-}
    depends_on:
      postgres:
        condition: service_healthy
    networks:
      - dokan-network
      - auth_network
    # The image's health check calls the API port, which the worker does not open
    healthcheck:
      disable: true
    restart: unless-stopped
```

No `ports`.

### When to enable the `daraz` profile

Only after all of these: the image holds the Daraz code, migration 039 is applied, and the server `.env` has
`DARAZ_ENABLED=true` and the four required settings.

```bash
docker compose -f docker-compose.staging.yml --profile daraz up -d
docker compose -f docker-compose.staging.yml --profile daraz ps
docker compose -f docker-compose.staging.yml --profile daraz logs --tail 50 worker   # "Daraz worker started"
```

- A plain `up -d` leaves the worker out, also after loading a new image. Use `--profile daraz` in every later
  update, or add `COMPOSE_PROFILES=daraz` to the server `.env` once Daraz is on.
- The profile keeps an unconfigured worker from starting. It does not stop one that is already enabled: **before
  switching Daraz off or removing a setting**, run
  `docker compose -f docker-compose.staging.yml --profile daraz rm --stop --force worker` and remove
  `COMPOSE_PROFILES=daraz`. Otherwise the restart policy starts it again and again.
- **A running worker must also be stopped, with the same command, before a rollback** (an older image, or
  restoring the backup) **and before migrating on an update.** After an update, start it again with
  `--profile daraz up -d`. After a rollback to an image without the Daraz code, leave it stopped and remove
  `COMPOSE_PROFILES=daraz`.
- After editing `.env`, use `up -d` (not `restart`), so the containers get the new values.
- Do not enable the profile with `docker-compose.rehearsal.yml`: that file does not override the worker's
  container name or database address.

## 4. Go-live steps still open, in order

1. **Owner: Daraz registration** (spec §3): developer account, "ERP System" app category, test seller account.
   Create the app only when ready to connect: an app not online 90 days after creation, or silent for 90 days,
   drops to 1 call a day. Register the callback address.
2. **Migration.** First make a restorable backup with `pg_dump -Fc`. **Do not run `db:migrate` without it**: if
   a command reports an error or the file is empty, stop. `db:migrate` applies every pending migration, not only
   039, and **also re-runs the taxonomy seed**. On this PC's local database 035 to 038 were also not recorded as
   applied on 2026-11-29. **On an update, stop a running worker first** (section 3).

   On the server (bash). Paste the whole block: it is **one command**, so the new image is loaded and the
   migration runs only if the dump was written, is not empty and can be listed. `pg_restore` runs inside the
   postgres container, so the host does not need it. Use this instead of the commands under "Later updates" in
   `STAGING_DEPLOYMENT.md`, which are not chained.

   ```bash
   f="backup-$(date +%F-%H%M%S).dump" &&
   docker compose -f docker-compose.staging.yml exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$f" &&
   test -s "$f" &&
   docker compose -f docker-compose.staging.yml exec -T postgres pg_restore --list < "$f" > /dev/null &&
   echo "Backup written and listed: $f" &&
   docker load -i grameen-business-api-staging.tar &&
   docker compose -f docker-compose.staging.yml run --rm app npm run db:migrate &&
   echo "Migration finished"
   ```

   If "Migration finished" does not appear, stop and read the error. If it does, restart with
   `docker compose -f docker-compose.staging.yml up -d` (add `--profile daraz` once the worker is on).

   On the development PC (PowerShell, in `business-backend`). Replace the `<...>` parts; `pg_dump` asks for the
   password, so do not put it in the command. Keep the file outside the repository: it holds the data.

   ```powershell
   $file = "<backup-folder>\dokan-$(Get-Date -Format 'yyyy-MM-dd-HHmmss').dump"
   & "E:\Programs\PostgreSQL\17\bin\pg_dump.exe" -h "<db-host>" -p 5432 -U "<db-user>" -d "<db-name>" -Fc -f $file
   if ($LASTEXITCODE -ne 0) { throw "Backup failed: do not migrate" }
   & "E:\Programs\PostgreSQL\17\bin\pg_restore.exe" --list $file     # must list the tables
   ```

   Then, as a separate step and only after the backup succeeded: `npm run db:migrate`.

   As an additional check, not a replacement for the backup, compare the row counts before and after the
   migration: on the development PC `npm run --silent db:counts`, on the server
   `docker compose -f docker-compose.staging.yml run --rm app npm run --silent db:counts > counts-before.txt`
   (afterwards the same into `counts-after.txt`).
3. **Test-account checks** (test account only). The test shop (the business used for the checks) needs a paid
   plan with the `daraz` feature (`dokandar`, `byabshayi` or `enterprise`); without it connecting and settings
   answer 403. Set the settings, start the API and the worker, then:
   - browser-check the page: terms, disabled and error states, no console errors;
   - connect the test seller;
   - confirm, and write into the spec §9: token response fields and lifetimes, which base address serves
     `/auth/*`, whether `state` comes back, whether a localhost return address is accepted, the refresh failure
     code, form-encoded `POST`, and the other points listed in §9 for the connection;
   - set the connection's `access_expires_at` to within the next 60 minutes and watch the worker refresh it (the
     worker looks every 10 minutes, and at start).

   Until these pass, phase 1 stays **built, not verified against Daraz**.
4. **Before any real vendor** (spec §3 and §7, phase 6): lawyer's wording for the Daraz terms (now `draft-1`), test
   traffic, security review and unmasking, app online. Then set `REACT_APP_DARAZ_ENABLED=true` in the ERP build.

# GEMINI.md: brief for Gemini agents on the Grameen Business repo

The owner uses both Gemini agents and Claude (Claude Code) on this repository, at the same time. This file tells you what the project is, where to look and what not to do. Claude follows the same rules. If anything here disagrees with `business-frontend/docs/HANDOFF.md`, follow HANDOFF and point out the difference in `business-frontend/docs/agent-worklog.md`.

## 1. Read first, in this order
1. `business-frontend/docs/HANDOFF.md`: current state, how to run things, working rules (§4), what is done (§5), next steps (§6) and open decisions (§7).
2. `business-frontend/docs/industry-platform-plan.md`: the phase plan you work from.
3. `business-frontend/docs/adr/decisions.md`: architecture decisions. ADR-009 to ADR-013 matter most.
4. `bangladesh_erp_industry_taxonomy.json`: industries and capability packs (source of truth).
5. `business-frontend/docs/agent-worklog.md`: who is working on what right now.

Background, only when needed:
- `bangladesh-business-erp-features.md`: the target feature list.
- `authserver.md` and `business-frontend/docs/gilab-auth-integration.md`: the GiLab auth server.
- `business-frontend/docs/accounting-survey.md`: accounting.
- `business-frontend/docs/implementation-plan.md`: sprints S5-S22.

## 2. The project in short
- **Grameen Business** is a multi-tenant ERP for Bangladeshi businesses of every industry, sold by subscription.
- **Grameen Bazaar** is a multivendor marketplace on top of it. It uses a marketplace module in the same backend.
- **Grameen Vendor** is the free plan (marketplace selling only).
- **GiLab Auth** is the single sign-on.
  - The GiLab role `grameen_business_tenant` is the business owner.
  - Manager, accountant, cashier and staff are **local roles in our database**. GiLab only holds their account (`saas_user`).
- **Each owner (tenant) can own several businesses.** Each business has one industry and its own features, books, customers and suppliers. Branches belong to a business.
- **The structure is a universal core plus capability packs.** The core never imports a pack, and core code never checks `if (industry === ...)`. Packs plug in through registries.

## 3. Repository layout
`E:\Projects\Grameen Innovation Lab\grameen-bussiness-solution` is one git repository on branch `main`.

| Folder | What | Tests |
|---|---|---|
| `business-backend/` | Express + PostgreSQL API on port 3040 | `npx jest --ci` (889 passing on 2026-11-21) |
| `business-frontend/` | ERP web app (Create React App + MUI) on port 3004 | PowerShell: `$env:CI='true'; npx react-scripts test --watchAll=false` (345 passing; 14 failures in 4 old suites are known, see HANDOFF §5) |
| `grameenbazaar/` | Bazaar storefront on port 3001 | same as the frontend |
| `business-pos/` | WPF .NET 8 desktop POS | `dotnet build` |
| `business-mobile/` | Flutter app (later) | |

Port 3000 is the owner's other app. Don't use it.

**Running locally:**
- Backend: `npm run dev` in `business-backend`.
- ERP frontend: `npm start` in `business-frontend`.
- The local GiLab auth server runs in Docker on :5001 (`../grameenauthserver`).
- The local test vendor login is in `business-backend/test-account.local.json`. It is git-ignored, so never copy it anywhere else.

Claude may already be running the servers on 3004/3040. Check before you start another copy.

## 4. Rules (the owner's, not optional)
1. **Test first, for every feature and fix.** Write the failing test, watch it fail for the right reason, then implement. Run the whole suite of the package you changed before you report.
2. **Backend tests never touch a real database.** `business-backend/.env` points at a real database.
   - Mock it: `jest.mock('../src/config/database', () => require('./helpers/noDb'))`.
   - Helpers are in `business-backend/tests/helpers/` (`auth.js` `bearer(userId, ...roles)`, `noDb.js`, `fakeClient.js`, `routeList.js`).
3. **New SQL must also run against the real schema** inside a transaction that is always rolled back (pattern in HANDOFF §3, "Scratch scripts"). Mocked tests have missed wrong column names, NOT NULL columns and bad syntax before. Features with UI are also checked in the browser.
4. **Do not commit, push, branch, stash, reset or rebase.** The owner commits. The working tree has a lot of uncommitted work from both agents and the owner, so never run `git checkout -- .`, `git clean` or anything else that discards changes.
5. **Do not change the local database** (migrations, inserts, deletes) without the owner's OK. Migrations go in `business-backend/schemas/migrations/NNN_name.sql`, numbered after the highest existing one, and must be additive and safe to re-run.
6. **Money and stock rules** (HANDOFF §4):
   - The server works out amounts. The UI only mirrors them.
   - Stock changes only through `src/inventory/stockLedger.js` `applyDelta`.
   - Document numbers are counted inside the transaction under `pg_advisory_xact_lock`.
   - Return every `DATE` column as `::text` (Bangladesh is UTC+6).
   - Map database errors 23505 and 23503 to a 409 with a readable Bangla message.
   - Check every id from the client against the tenant (and, after Phase 1, the business).
7. **Security:**
   - Every route is default-deny unless it's in `src/routes/publicRoutes.js`.
   - The tenant always comes from the logged-in user or their membership, never from the request body.
   - Secrets (GiLab client secret, SSLCommerz) live in the backend `.env` only.
8. **Bangla and English:** user-facing strings are Bangla first, with English where the screen already has it.
9. **Windows:**
   - Many files use CRLF line endings. Keep the file's existing line endings.
   - Bengali strings sometimes contain invisible joiners. Replace by line number if a text match fails.
   - `CI=true react-scripts build` treats ESLint warnings as errors, so run `npx eslint <files>` on what you touch.

## 5. Working alongside Claude
- **Claim before you start.** Add a row to `business-frontend/docs/agent-worklog.md` with the task, the files or folders you will change, and the date. Read the table first. **Never edit files another agent has claimed and not yet released.** If you need one, write a note in the log and pick other work.
- **Work in small, separate slices.** These areas are safe to split between agents:
  - backend vs frontend of a feature (agree the API shape first in the log)
  - different capability packs
  - different Phase 5 items
- **Shared files need a claim of their own**, and the claim should be short. Two agents editing these at once break each other:
  - `schemas/sql/schema.sql` and the migration numbers
  - `src/routes/index.js`, `src/plans/entitlements.js`, `src/finance/postingRules.js`, `src/inventory/stockLedger.js`
  - `business-frontend/src/App.js`, `src/config/modules.js`, `src/services/ErpApiService.js`
  - `docs/HANDOFF.md`
- **When you finish:** set your row in the log to done. Say what changed, which tests you added, the test counts, and what you checked against the real schema or in the browser. Add a short entry to HANDOFF §5 in the same style as the others: facts and file names, no marketing.
- **If you find a bug outside your slice**, write it in the log's "Found" section instead of fixing it silently.

## 6. Where to start
Take the next unclaimed item in HANDOFF §6. Phase 1 (separate businesses and branches) comes before Phase 2 (staff roles) and Phase 3 (taxonomy and packs). Phase 1's backend migration and its frontend business switcher can be done by different agents once the API shape (`X-Business-Id`, switcher endpoint) is agreed in the log.

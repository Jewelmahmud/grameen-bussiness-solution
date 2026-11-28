# Phase 2 design: local staff roles and memberships (backend)

Date 2026-11-21. Source: `docs/industry-platform-plan.md` §5 Phase 2 and §6 Q1. Owner approved the permission matrix as written ("Ok go ahead"). Frontend (staff screen, menu by permission) is Gemini's and is not part of this slice.

## Intent
The owner (GiLab `grameen_business_tenant`) lets other people work in the system with limited rights: manager, accountant, cashier, staff. Roles live only in our database (`core.tenant_members`); GiLab holds the account (name, phone, password) with the plain role `saas_user`.

## Goals
- A staff member signs in with their own GiLab account and works inside the owner's tenant, limited by role and by business.
- Every gated route checks the role's permission; the owner and platform admins are never blocked.
- The owner adds staff by mobile number (lookup in GiLab, else register a `saas_user`), changes role/scope, suspends, removes.
- Staff changes are written to an audit log.
- `/me/entitlements` tells the UI the member's role and permissions.

## Non-goals (later)
Warehouse/branch scope enforced inside queries (stored now, enforced with Phase 5 inventory), money/stock audit entries (the helper exists, callers added per module), price/discount override with limit (Phase 5 approvals), a person choosing between several tenants at login (most recent active membership wins for now), the staff screen and menu (Gemini).

## Anti-goals
No GiLab roles for manager/accountant/etc. No change to what owners see or can do. No member can reach staff, billing, tenant settings or the owner summary.

## Approaches considered
1. **Middleware per mounted module, role-to-permission matrix in code (chosen).** One pure matrix `src/auth/permissions.js`, one `requirePermission(module)` per mount in `routes/index.js`; action derived from method and path (GET read, `/receive` receive, `/approve` approve, else write). Small, testable, easy to extend per pack.
2. Permissions stored in the DB per role: flexible, but the owner has not asked for custom roles and it multiplies test surface. Later if needed.
3. Check inside every controller: scattered, easy to forget a route. Rejected.

## Design
- **Table `core.tenant_members`** (migration 010): `member_uuid`, `tenant_uuid`, `user_uuid`, `role` (manager|accountant|cashier|staff), `business_uuid` (NULL = all businesses), `branch_uuid`, `warehouse_uuid` (stored, not yet enforced), `status` (active|suspended|removed), `designation`, `phone`, `added_by_uuid`, timestamps; unique (tenant, user). **Table `core.audit_log`**: tenant, actor, action, entity type/id, details JSON, created_at.
- **Matrix** (modules: sales, catalog, inventory, purchasing, finance, halkhata, customers, reports, hr, warranty, logistics, branches): owner/admin everything. Manager: all modules, read/write/approve/receive; no staff, billing, settings. Accountant: finance + halkhata read/write/approve; read sales, purchasing, customers, inventory, catalog, reports, warranty, branches. Cashier: sales, customers, halkhata read/write; read inventory, catalog, warranty, branches. Staff: inventory read/write; purchasing read + receive; read catalog, branches.
- **Tenant resolution** (`TenantContext.resolve`): admin-like and owner roles unchanged; a user without those roles who has an active membership resolves to the member's tenant and `req.member` is set; no membership keeps today's 403. `resolveScope`: a member tied to one business may only use it (header differs = 403) and defaults to it.
- **Staff API** `/api/v1/staff` (owner / platform admin only; members get 403): `GET /`, `POST /lookup {phone}`, `POST /` , `PATCH /:memberUuid`, `DELETE /:memberUuid` (status removed). Adding checks the plan's `users` limit (owner + active members), business belongs to tenant, role is one of the four, the person is not the owner, no duplicate member. GiLab calls live in `src/auth/gilabAppClient.js` (headers `X-Application-ID`, `X-Client-Secret`, `X-End-User-IP`; env `GILAB_APP_ID`, `GILAB_APP_SECRET`); tests mock it, the real calls need Grameen Business on GiLab's trusted list (owner decision).
- **Errors:** denied = 403 `{ code: 'PERMISSION_DENIED', module, action }`.

## Left to the builder
Exact SQL, route list per module, response shapes of the staff API (documented in the worklog for Gemini).

## Verification
Test-first per slice; real-schema run of migration 010 plus the model in a rolled-back transaction; full jest; eslint on touched files.

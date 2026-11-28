# GiLab Auth Server Integration (S0 task C0)

Source: `authserver.md` (captured from a running server) plus the current backend code (`business-backend/src/services/authService.js`, `middleware/authMiddleware.js`, `utils/tenantContext.js`).

- Production: `https://auth.grameenbazaar.com`. Local: `http://localhost:5001`. The backend currently logs "Auth server: STAGING".

## 1. What GiLab gives us

| Need | Route | Notes |
|---|---|---|
| Login (email or phone + password, or phone OTP) | `POST /oauth/login` | Header `X-Application-ID` required in production. Returns `user`, `roles`, `tokens`. |
| Refresh | `POST /oauth/refresh` `{refreshToken}` | Access token 15 min, refresh 7 days, **not rotated**. |
| Logout | `POST /oauth/logout` | Ends the session only if the refresh token is sent. |
| Who am I | `GET /oauth/me` | Returns user, roles with company assignment, addresses. |
| Token check | `POST /oauth/introspect`, `GET /oauth/jwks`, OIDC discovery under `/.well-known` | Lets servers verify tokens without calling `/me` each time. |
| Register (self) | `POST /oauth/register` (phone required) and `POST /api/v1/registration` (role-based, public) | New accounts cannot log in until phone is verified (`401 VERIFICATION_REQUIRED`). |
| Verify | `POST /oauth/verify-phone`, `/verify-email`, `/resend-verification`, `/send-otp`, `/verify-otp` | |
| Self-add a role | `POST /oauth/me/roles` | Only self-assignable roles (today only `pathshala_user`). |
| Admin create users and roles | `POST /api/v1/admin/users/register` | Admin only. |
| Social login | `/oauth/google`, `/oauth/facebook` | Not run live. |
| Standard OAuth2 | `/oauth/authorize`, `/oauth/token`, `/oauth/userinfo` | Not run live. |

Other facts: errors are `{ success:false, error:{code,message,statusCode} }`; messages are mostly Bangla; rate limits are per IP (5 failed logins per 15 minutes on login routes, 100 requests per 15 minutes elsewhere); trusted server apps can send `X-Client-Secret` and `X-End-User-IP` so limits apply per end user instead.

## 2. Roles (as told by the product owner)

`grameen_business_tenant`, `grameen_bazaar_branch_admin`, `grameen_bazaar_vendor`, `grameen_bazaar_admin`, `grameen_bazaar_support`, `customer`, `admin`, `super_admin`.

Proposed meaning in our architecture:

| GiLab role | Who | In Business ERP | In Bazaar |
|---|---|---|---|
| `customer` | Shopper (default for every registered account) | none | buyer |
| `grameen_bazaar_vendor` | Seller. This is the **free "Grameen Vendor" plan** | vendor-only menu (products, orders, payouts, shop profile) | seller dashboard |
| `grameen_business_tenant` | Paying ERP subscriber (business owner) | full ERP per plan entitlements | can also sell if they switch it on |
| `grameen_bazaar_branch_admin` | Branch manager | to be defined (probably staff of a tenant) | branch-level admin |
| `grameen_bazaar_support` | Support agent | read-only | read-only support tools |
| `grameen_bazaar_admin`, `admin`, `super_admin` | Platform staff | admin console | admin console |

A paying subscriber keeps `grameen_bazaar_vendor` and gains `grameen_business_tenant`. **Roles say who you are; the ERP database says what your plan allows.** Limits and features come from plan entitlements in our DB, never from role names alone.

## 3. How the backend uses auth today

1. `attachUserFromToken` runs for every `/api/v1` request. It calls `GET /oauth/me` with the user's token and sets `req.user` (roles included). If that fails it falls back to `jwt.verify` with `JWT_SECRET`/`AUTH_JWT_SECRET`, and in non-production it decodes the token **without verifying** and defaults the role to `super_admin`.
2. Controllers call `TenantContext.resolve(req)`: roles decide read/write, an explicit `tenant_uuid` is honoured only for admins, otherwise the tenant is looked up from the user id in `core.tenant_settings`.
3. Login in the app goes through our backend (`authService.login`), which proxies to GiLab and adds `tenant_uuid`, `business_type_uuid`, `has_business`.

## 4. Problems found (see `s0-audit-report.md` for severity and fixes)

- Our role lists do not match GiLab's: `TENANT_VENDOR_ROLES` contains `grameen_bazaar_tenant`, `grameen_bazaar_vendor`, but not **`grameen_business_tenant`** (the real ERP owner role) or `grameen_bazaar_branch_admin`.
- One `/oauth/me` call per API request, all from the backend's IP, against GiLab's 100 requests per 15 minutes per IP limit. At real traffic this will return 429 for everyone.
- Fallback paths that trust unverified tokens (dev decode with a default `super_admin` role) and `req.body.user` as an identity source.
- Self-upgrade path is missing: `POST /oauth/me/roles` only allows `pathshala_user`, so "vendor pays, becomes business tenant" needs a server-to-server role grant that GiLab does not expose to apps.

## 5. Target integration design

1. **Verify tokens locally.** Fetch `/oauth/jwks` (cache it, refresh on `kid` miss) and verify signature, `exp`, `iss`, `aud` in middleware. No call per request. Keep `/oauth/introspect` only for sensitive operations (payouts, admin actions). If the access token does not contain the roles and company claims we need, ask the auth team to add them; otherwise load roles through a short-lived cache (60-120 s) keyed by user id, using a trusted-server client with `X-Client-Secret` and `X-End-User-IP`.
2. **One Application ID per app** (Business web, POS desktop, Business mobile, Bazaar web, Bazaar mobile) so sessions and audits are separable. Request these from the auth team.
3. **Session handling in clients:** keep the access token in memory, the refresh token in a secure store (httpOnly cookie for web via the backend, OS credential store for POS and mobile); refresh 1 minute before expiry; on a failed refresh, sign out. Offline POS: allow cashier sessions up to a configurable grace period (default 7 days, matching refresh lifetime) using a locally stored, revalidated session.
4. **Registration flows:**
   - Shopper: `POST /oauth/register` then phone OTP verification.
   - Vendor: `POST /api/v1/registration` with `roleName: grameen_bazaar_vendor` and the Bazaar `companyId`, then phone verification, then KYC in our app.
   - Business owner: same registration, then our plan checkout; on payment success our backend asks GiLab to add `grameen_business_tenant` (see gap 2 below) and creates/activates the tenant.
5. **Identity mapping:** `core.tenants.company_id` and `user_id` tie a tenant to GiLab. Because `user_id` is unique today, decide in ADR-001 whether one user may own several tenants.
6. **Single place for role names:** a config module with the GiLab role names and the capability each grants, used by middleware and the frontend (via `/me`).

## 5b. Questions and requests for the auth team

1. Do access tokens carry `roles`, `companyId` and a stable `iss`/`aud`? Is `/oauth/jwks` live in production (not run live)?
2. A server-to-server API to **grant and revoke a role** after a paid upgrade (today `/oauth/me/roles` is self-assign for `pathshala_user` only; admin registration needs an admin token).
3. Application IDs for each of our apps, and confirmation of the trusted-server client for the backend.
4. Is `grameen_business_tenant` registrable through `/api/v1/registration`? It is not in the allowed-role list in `authserver.md` (`customer`, `grameen_bazaar_vendor`, rider, tourism, pathshala roles).
5. Webhooks or events for user disabled, role revoked, and password reset (so we can cut sessions and suspend vendors quickly).
6. Refresh token rotation and reuse detection (currently not rotated) and per-device session listing.
7. Phone number normalisation differs between `/oauth/register` and `/api/v1/registration` (known issues 2 and 3); pick one rule so POS and Bazaar can share it.
8. How should staff accounts for a tenant (cashiers, managers) be created: by the owner through an API, or only by GiLab admins?

## 6. Work items created by this study
- S1: replace per-request `/me` with local JWKS verification; central role config; remove unsafe fallbacks (also listed in the audit report as critical).
- S1: tenant-owner role grant flow after payment (depends on question 2).
- S1: staff invitation flow (depends on question 8).

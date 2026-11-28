# Storefront Sign-in Through the Backend: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** The Grameen Bazaar storefront signs shoppers in only through the Grameen Business backend.

**Architecture:** The backend's `/api/v1/auth` routes proxy GiLab; the storefront's `gilab.js` calls those routes.

**Tech Stack:** Express + Jest/supertest (backend), CRA + Jest (storefront).

**Spec:** `docs/superpowers/specs/2026-11-28-storefront-backend-signin-design.md`

## Global Constraints
- Test first; backend tests mock the database (`tests/helpers/noDb`).
- No commit, stash, reset, checkout or clean. No migration. CRLF files stay CRLF.
- ERP email login and `/auth/register` (vendor sign-up) keep working unchanged.
- Never log passwords, tokens or the client secret.

## Review Focus
- A shopper sends `roleName` / `companyId` to customer registration: dropped.
- A client forges `X-Forwarded-For`: not forwarded as the end-user IP unless `TRUST_PROXY_HOPS` is set.
- Trusted-client settings half filled (id without secret): no secret headers sent.
- Login with neither email nor phone: 400, GiLab not called.
- Unverified phone: storefront still receives `VERIFICATION_REQUIRED`.

## Task 1: Backend routes
**Files:** modify `src/routes/authRoutes.js`, `src/routes/publicRoutes.js`, `src/controllers/authController.js`,
`src/services/authService.js`; create `tests/auth-storefront-signin.test.js`.
**Produces:** `POST /auth/login {email|phone, password}`; `POST /auth/register/customer
{firstName,lastName,phone,email?,password}` → `{success,user}`; `POST /auth/logout {refreshToken}`.
- [ ] Failing API tests, including the Review Focus cases · [ ] implement · [ ] `npx jest --ci tests/auth-` passes

## Task 2: Trusted server client
**Files:** modify `src/services/authService.js`, `src/controllers/authController.js`, `src/middleware/authMiddleware.js`,
`src/app.js`, `env.example`; same test file.
**Produces:** service methods take a last `{ endUserIp }` argument; headers sent only when `GILAB_APPLICATION_ID`,
`GILAB_CLIENT_SECRET` and a valid IP are all present.
- [ ] Failing tests · [ ] implement · [ ] `npx jest --ci` passes

## Task 3: Storefront
**Files:** modify `grameenbazaar/src/api/{gilab,index}.js`, `src/config/appConfig.js`, `.env`, `.env.example`,
`src/api/__tests__/gilab.test.js`.
**Consumes:** the Task 1 routes on `apiBaseUrl`.
- [ ] Change tests to the backend paths (no application-id header) and watch them fail · [ ] implement
- [ ] `CI=true npx react-scripts test --watchAll=false --testTimeout=30000` passes
- [ ] Browser: sign in on :3006 with the local test account; only :3040 is called

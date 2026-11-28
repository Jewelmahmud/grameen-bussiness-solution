# Storefront sign-in through the Grameen Business backend (short design)

Date: 2026-11-28. Status: approved by the owner.

## Intent
Owner: "Grameen Bazaar store front should be connected to GiLab but not directly. It should be connected to Grameen
Business Solution's backend for everything and grameen business backend will communicate with GiLab as needed."

## Today
Products, orders and checkout already call the backend. Sign-in (`grameenbazaar/src/api/gilab.js`) calls GiLab from
the browser, so it needs its own server address, application id and a CORS entry on GiLab.

## Goals
- The storefront calls only the Grameen Business backend: login (phone or email), shopper registration, phone code,
  resend, token refresh, logout.
- A shopper who registers is a GiLab `customer`, never a vendor.
- GiLab can keep limiting failed logins per shopper, not per backend server.

## Non-goals
Forms that save nothing (emergency, contact, careers, business account, password recovery) stay as fix-list item 3.
No ERP screen changes, no database migration, no payment gateway work.

## Approaches
1. **Proxy through the backend's `/api/v1/auth` (picked).** One server for the storefront; small backend additions.
2. Keep direct GiLab sign-in and add storefront ports to GiLab CORS. Less code, but contradicts the intent.

## Design
- `POST /api/v1/auth/login` accepts `email` or `phone`. Email login behaves as before.
- New public `POST /api/v1/auth/register/customer` forwards name, phone, optional email and password to GiLab
  `/oauth/register`. Other fields (role, company) are dropped. `/auth/register` stays the vendor sign-up.
- `POST /api/v1/auth/logout` passes the refresh token on, so GiLab ends that session.
- GiLab trusted server client: when `GILAB_APPLICATION_ID` and `GILAB_CLIENT_SECRET` are set, the backend sends
  `X-Application-ID`, `X-Client-Secret` and `X-End-User-IP` (from `req.ip`; set `TRUST_PROXY_HOPS` behind a proxy), and
  `applicationId` in the login and registration bodies. Unset: requests are unchanged.
- Storefront: `gilab.js` calls `/auth/...` on the API address; the `REACT_APP_AUTH_*` settings are removed;
  `REACT_APP_API_BASE_URL` is set in `.env`.

## Needs the owner
- GiLab must list the backend's application id in `TRUSTED_SERVER_APPLICATION_IDS` and the backend needs that app's
  client secret. Without it, 5 failed logins from anyone in 15 minutes block all logins through the backend
  (ERP login has this today), and GiLab's general limit (100 requests per 15 minutes) is shared too.
- Before setting `GILAB_APPLICATION_ID` in production, check that login with an application id still returns the roles
  ERP users need.
- Production `CORS_ORIGIN` on the backend must include the storefront address.

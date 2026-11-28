# Handoff: fix the Grameen Bazaar storefront (Claude, 2026-11-28 about 16:00 WEST)

## Request
The owner asked for a status check of `grameenbazaar/`, then (their words): "Update everything on memory docuements we
gonna start fixing this on switching to empty session". **Nothing in the storefront has been fixed yet.** This file is
the starting point for that session. Paths below are relative to `grameenbazaar/src/` unless they say otherwise. Line
numbers were read on 2026-11-28; recheck them.

## Before the first edit
1. `list_sessions`: [Finish Phase 5 (S6-S8), then start Phase 6] was running at 15:56 and starts a Phase 6 session
   afterwards. Gemini (Antigravity) also works in this tree.
2. Read `../../agent-worklog.md` and add an Active row for the storefront files you will touch. The Phase 5 row claims
   ERP and backend files, not `grameenbazaar/`. Shared backend files (`routes/index.js`, `publicRoutes.js`,
   `marketplaceRoutes.js`): small targeted edits, re-read first.
3. Rules: `../../HANDOFF.md` §4 and `../../../../GEMINI.md`. Test first; backend tests mock the database; no commit,
   stash, reset, checkout or clean; ask before any change to the local database or its rows; additive migrations only
   (033 is used, the Phase 5 session reserved 034; recheck the folder); CRLF files stay CRLF.
4. Owner's standing instruction for the apps (2026-11-28): "Remove all the fake data and use only what is real."
   Build on a real API, or show an honest empty / not-available state.

## State
- Storefront tests: 12 suites, 127 passing (15:52). They do not catch any defect below.
- Phase 8 storefront and backend work by Gemini (S8 to S14, see worklog Done rows) is **uncommitted**.
- Last commit: `f9bc6b0` (Phases 1-7, includes the storefront as it was before Phase 8).

## Progress (storefront fix session, 2026-11-28 about 16:20 WEST)
- **Item 1 (search) is fixed, uncommitted.** Home search field submits to `/search?q=`; the header has a search icon on
  every page except `/search` (the never-shown inline header box was removed); `/search` has its own text box. The
  header bazar links now scroll sideways: at 1440 px they had pushed cart and profile off screen. New
  `pages/__tests__/search.test.js`; storefront **13 suites, 137 passing**; ESLint 0 errors. Browser-checked on :3006
  at 1440 px and 375 px (no published product, so only the empty result was seen).
- **Question 4 answered by the owner:** every Grameen Business tenant / Grameen Bazaar vendor can switch on payment
  gateways (SSLCommerz, AmarPay, bKash, Nagad) by entering their own credentials. **Design in discussion, no code
  yet.** Open: how the platform commission is collected when vendors are paid directly; carts with several sellers.
- **Item 2 fixed, uncommitted. Question 1 answered: the free delivery and 5% discount offer is dropped.** Cart and
  checkout share `utils/orderTotals.js` (৳60 per seller); the coupon box is removed; free-delivery promises removed
  from Help and the delivery policy. Storefront 154 passing; ৳2,500 item shows ৳2,560 in cart and checkout.
- Needs the owner: `pages/DeliveryPolicy.js` still publishes distance-based charges (৳10-250) and a ৳15 COD fee that
  the server does not charge. Seen: with a dark colour scheme the cart page headings are unreadable on black.
- Items 3 and 5 (rest) not started; questions 2 and 3 still open.
- **Owner rule (2026-11-28): the storefront calls only the Grameen Business backend; the backend talks to GiLab.**
  Done for sign-in, uncommitted (spec `../specs/2026-11-28-storefront-backend-signin-design.md`): `/api/v1/auth/login`
  takes email or phone, new `/auth/register/customer`, logout ends the GiLab session. Storefront login now works on
  :3006 (this replaces the CORS note under "How to run and check"). Backend 1,922 and storefront 139 tests passing.
  Customer registration and SMS code were not run live (would create a local account).
- Still needed: GiLab `TRUSTED_SERVER_APPLICATION_IDS` + backend `GILAB_APPLICATION_ID` / `GILAB_CLIENT_SECRET` (else
  all users share one failed-login limit); production `CORS_ORIGIN` and `TRUST_PROXY_HOPS`;
  `grameenbazaar/.env` holds an OpenRouter key that CRA builds into the public JavaScript.
- Logout added to the header profile menu (storefront 145 passing, browser-checked); it renews an expired access
  token first so the GiLab session really ends.

## Fix list, in the suggested order (line numbers from before these fixes)

### 1. Search cannot be reached (FIXED, see Progress)
- `pages/Home.js:375-386`: the hero search field has no value, change or submit handler; Enter and the button do
  nothing.
- `components/Header.js:91-94`: header search shows only on `/categories`, `/stores`, `/products`, none of which is a
  route, so it never shows. Its handler (`:156`) already navigates to `/search?query=`.
- `pages/SearchPage.js` has price and sort filters but no text box. It accepts `?q=` and `?query=`.

### 2. Cart and checkout show different totals (checked in the browser)
- `pages/Cart.js:95-97`: free delivery above ৳1,000 and 5% off above ৳2,000. A ৳2,500 item shows ৳2,375.
- `pages/CheckoutPage.js:26,97`: ৳60 per seller, no discount: the same cart shows ৳2,560.
- Server: `business-backend/src/marketplace/marketplaceOrderRules.js:4` `DELIVERY_FEE_FLAT = 60`, no discount.
- Assumed fix (owner has not decided): the cart matches the server. Ask if the free delivery or discount offer is
  wanted; if so it belongs in the server rules.
- `pages/Cart.js` coupon box and button (around `:369-385`) have no handler; there is no coupon API.

### 3. Actions that look successful and save nothing (read in code)
No backend endpoint for any of these was found in `business-backend/src/routes`.
| Where | What happens |
|---|---|
| `components/EmergencyServiceButton.js:256-289` | **Emergency gas and medicine orders**: `console.log`, dialog closes. Most urgent |
| `pages/Contact.js:71-80` | success message, nothing sent |
| `pages/Career.js:209-219`, `pages/JobDetail.js:239-249` | job applications: success message, nothing sent |
| `pages/BusinessAccount.js:257-262` | registration: `console.log`, dialog closes |
| `components/PasswordRecoveryPopup.js:53-56` | waits 800 ms, reports success (TODO comment) |

Password recovery: a search of `../grameenauthserver/src/routes` found only employee forgot-password and admin
reset routes, so there seems to be no shopper self-service reset to call.

### 4. Online payment without a payment step (read in code)
`pages/CheckoutPage.js:184-187` offers bKash, Nagad and card; `business-backend/src/models/MarketplaceOrderModel.js`
saves every order `unpaid` and nothing redirects to a gateway. SSLCommerz sandbox credentials are still with the owner.

### 5. Smaller defects
- `components/MusicPlayer.js:79,84`: file names have a doubled letter; the files are
  `public/radio/mon_majhi_khobordar.mp3` and `mon_amar_dehokhori.mp3` (first one confirmed to return HTML).
- Placeholder contacts `+880 1234 567890` (`Header.js:227`, `Footer.js:72`, `Contact.js:100,134`, `Help.js:185`) and
  the "#123" address in `i18n/*/footer.js`. **Real values needed from the owner.**
- `components/Header.js:86,115`: language defaults to `en`, the rest of the app to `bn`.
- `pages/Home.js:253-255`: three partners share `id: 10` (duplicate React key errors in the console).

## Missing or incomplete (after the fixes)
- Account (`pages/customer/Dashboard.js`): latest 20 orders and return request only. No order detail page
  (`marketplace.getBuyerOrder` is unused), saved addresses, profile editing or wishlist.
- No link to a seller's store page (`/stores/:businessUuid`) from any page or component.
- The chosen location does not filter products.
- Reviews: any logged-in user can review without having bought; the storefront sends no reviewer name; the public
  `listReviews` (`business-backend/src/models/MarketplaceProductModel.js:246-258`) returns each reviewer's `user_uuid`.
- Product, search, checkout, account and bazaar pages are Bangla only.
- From `../../implementation-plan.md` S10-S14: server-rendered pages (the app is CRA, client rendered), Bangla and
  English search tuning, SMS/WhatsApp order updates, courier API and rates (courier and tracking number are typed by
  hand), COD reconciliation, buyer payment gateway, stock reservation with expiry, payout runs and money ledger,
  coupons, fraud rules, vendor scoring. A return approval only marks the order refunded and restores stock.
- Admin moderation, KYC review and payout summary were reported as backend endpoints only; no storefront screen seen.

## How to run and check
- Tests: in `grameenbazaar/`, `CI=true npx react-scripts test --watchAll=false --testTimeout=20000`.
  Backend: in `business-backend/`, `npx jest --ci`.
- At 15:50 servers were already listening: backend :3040 and a storefront on :3006 (started by another agent).
  `business-frontend/.claude/launch.json` has `grameenbazaar-storefront` on :3001, but something else was listening
  there; check before starting it. Storefront env: `grameenbazaar/.env` points to `http://localhost:3040`.
- Login goes from the browser to the auth server (`localhost:5001`). An earlier worklog row says its CORS allows only
  ports 3000, 3001 and 3004, so storefront login on :3006 may fail (not tried).
- **The local marketplace had no published product** (`GET /api/v1/marketplace/products` returned total 0), so the
  product grid, product page, reviews and a real order were not browser-checked. Publishing a test product (ERP
  `/business/dashboard/marketplace`, then admin approval) changes local data: ask the owner first.
- The status check added one temporary cart item in the browser and restored the empty cart.

## Questions for the owner
1. Keep the free delivery over ৳1,000 and 5% discount offer, or drop it?
2. Real phone number, email and address?
3. Emergency, contact, careers and business-account forms: build the backend, or replace with phone / "not available"?
4. Until a gateway exists, offer cash on delivery only?

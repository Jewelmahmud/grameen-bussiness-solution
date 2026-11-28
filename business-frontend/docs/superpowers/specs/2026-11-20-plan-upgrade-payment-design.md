# Plan upgrade payment (design, short)

Date: 2026-11-20 · Status: approved by owner (chat, 2026-11-20)

## Intent
A vendor on `/business/dashboard/upgrade` picks a paid plan and a billing period, pays through
SSLCommerz, and comes back with the plan active (locks gone). This turns the plan-locked modules
work into revenue. Follows HANDOFF §6 item 2.

## Today
- Backend: `POST /payment/initiate {planCode}` (DB price = monthly `subscription_amount`, intent row),
  `POST /payment/ipn` (gateway-verified, amount/currency matched, applied once via
  `PaymentIntentModel.markPaid`, then `BusinessModel.updateSubscriptionPlan` = +1 month, payment row),
  `GET /payment/success?tran_id=` (caller's own intent status). Sandbox keys in `.env`.
- Frontend: upgrade page with disabled pay button; no payment return pages.

## Goals
- Billing period choice: monthly (`subscription_amount`) or yearly (`annual_amount`); end date +1 month / +1 year.
- Pay button on the upgrade page starts SSLCommerz for the selected plan + period.
- Gateway returns (SSLCommerz POSTs the browser to success/fail/cancel URLs) land on the backend,
  which redirects to the frontend result page.
- Success return verifies the payment itself (by `val_id`) and applies it with the same once-only
  code as the IPN, so payments complete even when the IPN can't reach the server (local dev).
- Result page `/business/dashboard/payment/result?tran_id=`: paid → "আপনার প্ল্যান চালু হয়েছে",
  entitlements refreshed; failed/cancelled → message + "আবার চেষ্টা করুন"; pending → re-checks a few times.

## Non-goals
Auto-renewal, expiry downgrade, refunds, invoices (S4 billing); proration between paid plans;
bKash/Nagad direct APIs (SSLCommerz covers them).

## Anti-goals
- Price, plan, period or tenant ever taken from the browser or the gateway POST body.
- A payment applied twice (IPN + return), or a plan switched without a gateway-verified payment.
- The return endpoints letting someone mark another tenant's intent paid or failed.

## Approaches
One sensible way (owner approved): reuse the existing intent + verification flow and add the period,
the backend return endpoints and the frontend pieces. Rejected: frontend-only return pages (SPA cannot
receive the gateway's POST); IPN-only completion (never completes locally, slow in production).

## Design
- Migration **007**: `core.subscription_payment_intents.billing_period VARCHAR(10) NOT NULL DEFAULT 'monthly'`
  with CHECK in ('monthly','annual'); additive, idempotent.
- `initiate` accepts `period` ('monthly' default | 'annual'); amount from `annual_amount` for annual
  (400 if not > 0); stored on the intent; gateway return URLs → backend `/api/v1/payment/return/{success,fail,cancel}`.
- One apply function (shared by IPN and success return): verify with gateway → match tran_id,
  amount, currency → `markPaid` once → `updateSubscriptionPlan(tenant, plan, period)` → payment row.
- Return endpoints are public (gateway-driven, added to the public allow-list), accept form posts,
  never trust the body beyond `tran_id`/`val_id`, and always 302 to the frontend result page.
  Fail/cancel change nothing in the DB (builder's call: an unverified POST must not alter an intent);
  they redirect with `&outcome=fail|cancel`, and the result page shows that while the intent is still pending.
- `GET /payment/success` also returns `billingPeriod`.
- Frontend: `src/payment/paymentService.js` (initiate, status); upgrade page gets a Monthly/Yearly toggle and
  an enabled pay button ("৳<amount> পরিশোধ করুন") → `window.location.assign(paymentUrl)`; result page
  under the dashboard routes; on paid, `usePlan().refresh()`.

## Left to the builder
Exact copy, toggle styling, number of pending re-checks (a few, ~2 s apart).

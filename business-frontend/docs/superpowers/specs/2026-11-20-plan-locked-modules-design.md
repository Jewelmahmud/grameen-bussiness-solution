# Plan-locked dashboard modules (design, short)

Date: 2026-11-20 · Status: awaiting owner approval

## Intent
Free vendors (`vendor_free`) should *see* the paid ERP modules (POS, Sales, Accounting, HR, ...) in the
sidebar, locked, so they get a glimpse of what upgrading unlocks and are nudged to upgrade.
Today the sidebar hides those modules entirely (`filterMenuByPlan`) and a typed URL opens the real
screen, whose API calls then fail with 403 `PLAN_FEATURE_REQUIRED`.

## Goals
- Every module stays in the sidebar; ones the plan lacks show a lock badge.
- Opening a locked module (menu click, typed URL, bookmark) shows an "Unlock this feature" page in place
  of the screen: feature name, cheapest plan that includes it, the plan the vendor asked for at
  sign-up (`requested_plan_code`) highlighted, and an Upgrade button.
- Dashboard home: one "Unlock more" card for free/limited plans listing the locked modules.

## Non-goals
- Real payment/checkout (next HANDOFF item). The upgrade view's final "pay" step shows "coming soon".
- Changing backend enforcement (it already refuses with 403; unchanged).
- Module Settings switches, business-type module sets.

## Anti-goals
- A locked page that looks like an error or a broken screen.
- Legacy tenants (NULL `plan_code`) or a failed entitlements load losing access: they keep seeing
  everything unlocked, as today.

## Approaches (owner picked A)
- **A. Lock in menu + route gate (picked).** Menu items get `locked` instead of being removed; a `PlanGate`
  wrapper around plan-gated routes renders the unlock page. Covers typed URLs, no 403 noise.
- B. Menu lock only: typed URLs still hit 403 screens.
- C. Redirect all locked clicks to one upgrade page: feels like a wall, loses the "preview" feel.

## Design
- `config/planFeatures.js`: new `markMenuByPlan(items, entitlements)` returns all items with
  `locked: true` on disallowed ones (group locked only when all its sub-items are). `filterMenuByPlan`
  stays for any other caller. New `cheapestPlanFor(plans, feature)` using `/plans` `planFeatures`.
- `InventoryDashboard.js` sidebar: use `markMenuByPlan`; locked items render with a lock icon and
  muted text but stay clickable (same path).
- `components/plan/PlanGate.js`: `<PlanGate feature="accounting">…</PlanGate>`; uses `usePlan().allows`.
  While entitlements load → render children (same as today). Not allowed → `<LockedFeature feature>`.
  Wrapped around the dashboard routes that have a `feature` in the menu, and the POS route.
- `components/plan/LockedFeature.js`: unlock page (Bangla copy, matching the app): feature name, short
  benefit line, cheapest plan card + requested plan highlighted, "Upgrade" → `/business/dashboard/upgrade?plan=<code>`.
- Upgrade view (`/business/dashboard/upgrade`): plan comparison (reuse `usePlans` / existing pricing
  cards), current plan marked, requested plan pre-selected; pay button disabled "শীঘ্রই আসছে".
- Dashboard home: "Unlock more" card when `entitlements.free` (or any feature locked), listing locked modules.
- Backend: `/me/entitlements` also returns `requestedPlanCode` (from `core.tenants.requested_plan_code`,
  null if none). Additive, no migration.

## Feature → label map
Feature names for the unlock page come from one map in `planFeatures.js` (pos, sales, purchasing,
customers, khata, reports, accounting, hr, serial_warranty, courier, ...).

## Testing (test-first)
Frontend: `markMenuByPlan`, `cheapestPlanFor`, `PlanGate` (allowed / locked / loading / legacy),
`LockedFeature` (shows cheapest + requested plan), sidebar renders lock. Backend: entitlements route
returns `requestedPlanCode` (DB mocked). Then a browser check with the local free test vendor.

## Left to the builder
Exact icon/colour of the lock badge, card layout, copy wording.

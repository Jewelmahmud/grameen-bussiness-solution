-- 006: remember the plan a vendor picked at sign-up.
-- New tenants start on plan_code 'vendor_free'; the picked (possibly paid) plan is stored here
-- so an upgrade can be offered. It never grants features by itself.
ALTER TABLE core.tenants
    ADD COLUMN IF NOT EXISTS requested_plan_code VARCHAR(50);

COMMENT ON COLUMN core.tenants.requested_plan_code IS
    'Plan picked at sign-up (core.subscription_plans.code). Informational until paid; plan_code is what applies.';

-- 031: expenses and supplier payments in the approval queue
-- (design business-frontend/docs/superpowers/specs/2026-11-28-phase5-completion-design.md S4).
-- What was asked for is kept in `payload`; nothing else is recorded until approval.
-- Idempotent. The kind checks are replaced by wider ones; no row is changed.

ALTER TABLE core.approval_requests
    ADD COLUMN IF NOT EXISTS payload JSONB;

ALTER TABLE core.approval_requests DROP CONSTRAINT IF EXISTS approval_requests_kind_check;
ALTER TABLE core.approval_requests ADD CONSTRAINT approval_requests_kind_check
    CHECK (kind IN ('purchase_order', 'stock_adjustment', 'expense', 'supplier_payment'));

ALTER TABLE core.approval_rules DROP CONSTRAINT IF EXISTS approval_rules_kind_check;
ALTER TABLE core.approval_rules ADD CONSTRAINT approval_rules_kind_check
    CHECK (kind IN ('purchase_order', 'stock_adjustment', 'expense', 'supplier_payment'));

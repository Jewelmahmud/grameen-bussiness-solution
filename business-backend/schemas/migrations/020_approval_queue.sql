-- 020: approval rules and the approval queue for purchase orders and stock adjustments
-- (design business-frontend/docs/superpowers/specs/2026-11-28-receivables-purchasing-approvals-design.md §5).
-- Additive and idempotent. No rule is switched on by this migration.

CREATE TABLE IF NOT EXISTS core.approval_rules (
    id BIGSERIAL PRIMARY KEY,
    tenant_uuid UUID NOT NULL,
    business_uuid UUID NOT NULL,
    kind VARCHAR(30) NOT NULL CHECK (kind IN ('purchase_order', 'stock_adjustment')),
    enabled BOOLEAN NOT NULL DEFAULT false,
    threshold DECIMAL(15,2) NOT NULL DEFAULT 0 CHECK (threshold >= 0),
    manager_can_approve BOOLEAN NOT NULL DEFAULT false,
    updated_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, kind)
);

CREATE TABLE IF NOT EXISTS core.approval_requests (
    id BIGSERIAL PRIMARY KEY,
    approval_uuid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL,
    business_uuid UUID NOT NULL,
    kind VARCHAR(30) NOT NULL CHECK (kind IN ('purchase_order', 'stock_adjustment')),
    subject_uuid UUID NOT NULL,
    subject_number VARCHAR(50),
    summary TEXT,
    amount DECIMAL(15,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    requested_by_uuid UUID,
    requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    decided_by_uuid UUID,
    decided_at TIMESTAMP,
    decision_note TEXT
);

-- One open request per document.
CREATE UNIQUE INDEX IF NOT EXISTS uq_approval_requests_open
    ON core.approval_requests (tenant_uuid, kind, subject_uuid) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_approval_requests_business
    ON core.approval_requests (tenant_uuid, business_uuid, status);

COMMENT ON TABLE core.approval_rules IS 'Per business: which documents of staff wait for approval.';
COMMENT ON TABLE core.approval_requests IS 'Approval queue and its history.';

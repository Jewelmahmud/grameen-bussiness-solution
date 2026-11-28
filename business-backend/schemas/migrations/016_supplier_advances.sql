-- 016: using a supplier advance against a purchase order
-- (design business-frontend/docs/superpowers/specs/2026-11-28-receivables-purchasing-approvals-design.md §1).
-- Additive and idempotent. The advance itself is a finance.payments row (reference_type 'supplier_advance');
-- this table records how much of it paid which order, so no money is counted twice.

CREATE TABLE IF NOT EXISTS purchasing.advance_applications (
    id BIGSERIAL PRIMARY KEY,
    application_uuid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL,
    business_uuid UUID NOT NULL,
    supplier_uuid UUID NOT NULL,
    po_uuid UUID NOT NULL,
    amount DECIMAL(15,2) NOT NULL CHECK (amount > 0),
    applied_date DATE NOT NULL,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_advance_applications_supplier
    ON purchasing.advance_applications (tenant_uuid, business_uuid, supplier_uuid);
CREATE INDEX IF NOT EXISTS idx_advance_applications_po
    ON purchasing.advance_applications (po_uuid);

COMMENT ON TABLE purchasing.advance_applications IS 'Supplier advance used to pay a purchase order (no money moves).';

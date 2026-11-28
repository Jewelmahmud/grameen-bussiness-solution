-- 030: landed cost becomes money paid that raises cost price, and supplier bills
-- (design business-frontend/docs/superpowers/specs/2026-11-28-phase5-completion-design.md S3).
-- Additive and idempotent.

ALTER TABLE purchasing.landed_costs
    ADD COLUMN IF NOT EXISTS method VARCHAR(30),
    ADD COLUMN IF NOT EXISTS payment_uuid UUID,
    ADD COLUMN IF NOT EXISTS allocation JSONB;

-- The supplier's own invoice, kept for checking. What is owed still comes from the purchase order.
CREATE TABLE IF NOT EXISTS purchasing.supplier_bills (
    bill_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    po_uuid UUID NOT NULL REFERENCES purchasing.purchase_orders(po_uuid) ON DELETE CASCADE,
    supplier_uuid UUID NOT NULL REFERENCES purchasing.suppliers(supplier_uuid) ON DELETE RESTRICT,
    bill_number VARCHAR(80) NOT NULL,
    bill_date DATE NOT NULL DEFAULT CURRENT_DATE,
    due_date DATE,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'cancelled')),
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- A supplier's bill number is recorded once (a cancelled record can be entered again).
CREATE UNIQUE INDEX IF NOT EXISTS uq_supplier_bills_number
    ON purchasing.supplier_bills (tenant_uuid, business_uuid, supplier_uuid, LOWER(bill_number))
    WHERE status <> 'cancelled';
CREATE INDEX IF NOT EXISTS idx_supplier_bills_order
    ON purchasing.supplier_bills (tenant_uuid, business_uuid, po_uuid);

-- Migration 023: Purchase extras (supplier debit notes and PO landed cost allocation)
-- Additive and idempotent. Safe to re-run.

CREATE TABLE IF NOT EXISTS purchasing.debit_notes (
    debit_note_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    debit_note_number VARCHAR(50) NOT NULL,
    supplier_uuid UUID NOT NULL REFERENCES purchasing.suppliers(supplier_uuid) ON DELETE RESTRICT,
    po_uuid UUID REFERENCES purchasing.purchase_orders(po_uuid) ON DELETE SET NULL,
    debit_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'applied', 'cancelled')),
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, debit_note_number)
);

CREATE INDEX IF NOT EXISTS idx_debit_notes_scope
    ON purchasing.debit_notes (tenant_uuid, business_uuid, supplier_uuid, debit_date DESC);

CREATE TABLE IF NOT EXISTS purchasing.landed_costs (
    landed_cost_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    po_uuid UUID NOT NULL REFERENCES purchasing.purchase_orders(po_uuid) ON DELETE CASCADE,
    cost_type VARCHAR(50) NOT NULL DEFAULT 'freight' CHECK (cost_type IN ('freight', 'customs', 'insurance', 'handling', 'other')),
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    allocation_method VARCHAR(20) NOT NULL DEFAULT 'by_value' CHECK (allocation_method IN ('by_value', 'by_quantity', 'equal')),
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_landed_costs_po
    ON purchasing.landed_costs (tenant_uuid, business_uuid, po_uuid);

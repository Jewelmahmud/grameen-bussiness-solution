-- 019: purchase requisitions and goods received notes
-- (design business-frontend/docs/superpowers/specs/2026-11-28-receivables-purchasing-approvals-design.md §4).
-- Additive and idempotent. Goods received before this migration have no note.

CREATE TABLE IF NOT EXISTS purchasing.requisitions (
    id BIGSERIAL PRIMARY KEY,
    requisition_uuid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL,
    business_uuid UUID NOT NULL,
    requisition_number VARCHAR(50) NOT NULL,
    warehouse_uuid UUID,
    needed_by DATE,
    note TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'converted')),
    requested_by_uuid UUID,
    decided_by_uuid UUID,
    decided_at TIMESTAMP,
    decision_note TEXT,
    po_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_requisitions_number
    ON purchasing.requisitions (tenant_uuid, business_uuid, requisition_number);
CREATE INDEX IF NOT EXISTS idx_requisitions_status
    ON purchasing.requisitions (tenant_uuid, business_uuid, status);

CREATE TABLE IF NOT EXISTS purchasing.requisition_items (
    id BIGSERIAL PRIMARY KEY,
    requisition_uuid UUID NOT NULL REFERENCES purchasing.requisitions (requisition_uuid) ON DELETE CASCADE,
    product_uuid UUID NOT NULL,
    variant_uuid UUID,
    quantity DECIMAL(15,3) NOT NULL CHECK (quantity > 0),
    note TEXT
);

CREATE INDEX IF NOT EXISTS idx_requisition_items_requisition
    ON purchasing.requisition_items (requisition_uuid);

CREATE TABLE IF NOT EXISTS purchasing.goods_receipts (
    id BIGSERIAL PRIMARY KEY,
    grn_uuid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL,
    business_uuid UUID NOT NULL,
    grn_number VARCHAR(50) NOT NULL,
    po_uuid UUID NOT NULL,
    supplier_uuid UUID NOT NULL,
    warehouse_uuid UUID NOT NULL,
    received_date DATE NOT NULL,
    challan_number VARCHAR(100),
    note TEXT,
    received_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_goods_receipts_number
    ON purchasing.goods_receipts (tenant_uuid, business_uuid, grn_number);
CREATE INDEX IF NOT EXISTS idx_goods_receipts_po
    ON purchasing.goods_receipts (po_uuid);

CREATE TABLE IF NOT EXISTS purchasing.goods_receipt_items (
    id BIGSERIAL PRIMARY KEY,
    grn_uuid UUID NOT NULL REFERENCES purchasing.goods_receipts (grn_uuid) ON DELETE CASCADE,
    product_uuid UUID NOT NULL,
    variant_uuid UUID,
    received_quantity DECIMAL(15,3) NOT NULL DEFAULT 0 CHECK (received_quantity >= 0),
    rejected_quantity DECIMAL(15,3) NOT NULL DEFAULT 0 CHECK (rejected_quantity >= 0),
    reject_reason TEXT,
    CHECK (received_quantity + rejected_quantity > 0)
);

CREATE INDEX IF NOT EXISTS idx_goods_receipt_items_grn
    ON purchasing.goods_receipt_items (grn_uuid);

COMMENT ON TABLE purchasing.requisitions IS 'A request to buy; an approved one becomes a purchase order.';
COMMENT ON TABLE purchasing.goods_receipts IS 'Goods received note. Rejected quantities never enter stock.';

-- 034: files attached to a business's records
-- (design business-frontend/docs/superpowers/specs/2026-11-28-phase5-completion-design.md S8).
-- Additive and idempotent. The files themselves are on the server's disk, outside the public upload folder.

CREATE TABLE IF NOT EXISTS core.attachments (
    attachment_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    entity_type VARCHAR(30) NOT NULL
        CHECK (entity_type IN ('purchase_order', 'supplier_bill', 'expense', 'sale', 'customer', 'supplier')),
    entity_uuid UUID NOT NULL,
    file_name VARCHAR(200) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
    stored_name VARCHAR(80) NOT NULL UNIQUE,
    uploaded_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_attachments_record
    ON core.attachments (tenant_uuid, business_uuid, entity_type, entity_uuid);

COMMENT ON TABLE core.attachments IS 'Files on records; stored_name is the file under ATTACHMENTS_PATH/<tenant>/<business>/.';

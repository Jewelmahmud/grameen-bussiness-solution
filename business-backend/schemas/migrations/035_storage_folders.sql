-- 035: the folder names of each shop's files in object storage
-- (design business-frontend/docs/superpowers/specs/2026-11-28-r2-storage-staging-design.md §4).
-- Additive and safe to run twice. A name is chosen at the first upload and never changed.

CREATE TABLE IF NOT EXISTS core.storage_folders (
    business_uuid UUID PRIMARY KEY REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    owner_folder VARCHAR(80) NOT NULL,
    shop_folder VARCHAR(80) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_storage_folders_tenant ON core.storage_folders (tenant_uuid);

COMMENT ON TABLE core.storage_folders IS 'Folder names of a shop''s files in object storage; fixed once chosen.';

-- 038: vendor verification files
-- (design business-frontend/docs/superpowers/specs/2026-11-28-r2-storage-staging-design.md §5.2).
-- Additive and safe to run twice. The files are in the private bucket under storage_key.

CREATE TABLE IF NOT EXISTS marketplace.kyc_documents (
    document_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('nid_front', 'nid_back', 'trade_licence', 'tin', 'other')),
    file_name VARCHAR(200) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
    storage_key VARCHAR(500) NOT NULL UNIQUE,
    uploaded_by_uuid UUID,
    verified_at TIMESTAMP,
    replaced_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_kyc_documents_business
    ON marketplace.kyc_documents (business_uuid, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kyc_documents_current
    ON marketplace.kyc_documents (business_uuid, kind) WHERE replaced_at IS NULL AND kind <> 'other';

COMMENT ON TABLE marketplace.kyc_documents IS
  'Vendor verification files. replaced_at: no longer current, kept for admins. verified_at: part of a verification.';

-- 040: extra capability packs of one business
-- (design business-frontend/docs/superpowers/specs/2026-11-30-business-type-platform-design.md, phase 1).
-- A business gets the packs of its type; a row here switches one on or off (the owner's choice).
-- Additive and safe to run twice.

CREATE TABLE IF NOT EXISTS business.business_packs (
    tenant_uuid UUID NOT NULL,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    pack_id TEXT NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    source VARCHAR(20) NOT NULL CHECK (source IN ('owner', 'existing_data')),
    updated_by_uuid UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (business_uuid, pack_id)
);

COMMENT ON TABLE business.business_packs IS 'Capability packs switched on or off for one business, on top of the packs of its type.';

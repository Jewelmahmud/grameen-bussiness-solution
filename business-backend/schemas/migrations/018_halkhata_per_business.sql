-- 018: halkhata events, invitations and settings belong to a business (design 2026-11-28 §3).
-- Additive and idempotent. Existing rows go to the tenant's primary business.

ALTER TABLE finance.halkhata_events
    ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE finance.halkhata_invitations
    ADD COLUMN IF NOT EXISTS business_uuid UUID;
-- The due collection written when an invited customer paid at the event.
ALTER TABLE finance.halkhata_invitations
    ADD COLUMN IF NOT EXISTS payment_uuid UUID;

UPDATE finance.halkhata_events e SET business_uuid = (
    SELECT b.business_uuid FROM business.businesses b
    WHERE b.tenant_uuid = e.tenant_uuid
    ORDER BY b.is_active DESC, b.is_primary DESC, b.created_at ASC
    LIMIT 1)
WHERE e.business_uuid IS NULL;

UPDATE finance.halkhata_invitations i SET business_uuid = e.business_uuid
FROM finance.halkhata_events e
WHERE i.business_uuid IS NULL AND e.event_uuid = i.event_uuid;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM finance.halkhata_events WHERE business_uuid IS NULL)
       OR EXISTS (SELECT 1 FROM finance.halkhata_invitations WHERE business_uuid IS NULL) THEN
        RAISE EXCEPTION 'migration 018: halkhata rows without a business';
    END IF;
END $$;

ALTER TABLE finance.halkhata_events ALTER COLUMN business_uuid SET NOT NULL;
ALTER TABLE finance.halkhata_invitations ALTER COLUMN business_uuid SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_halkhata_events_tenant_business
    ON finance.halkhata_events (tenant_uuid, business_uuid);
CREATE UNIQUE INDEX IF NOT EXISTS uq_halkhata_invitations_event_customer
    ON finance.halkhata_invitations (event_uuid, user_uuid);

-- Only the settings the app acts on (the old finance.halkhata_settings table is left unused).
CREATE TABLE IF NOT EXISTS finance.halkhata_business_settings (
    tenant_uuid UUID NOT NULL,
    business_uuid UUID NOT NULL,
    invitation_message TEXT,
    reminder_message TEXT,
    treat_budget_per_customer DECIMAL(15,2) NOT NULL DEFAULT 0,
    updated_by_uuid UUID,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_uuid, business_uuid)
);

COMMENT ON TABLE finance.halkhata_business_settings IS 'Halkhata invitation and reminder texts and treat budget, per business.';

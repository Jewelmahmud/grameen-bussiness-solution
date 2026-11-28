-- 017: the log of text messages sent by shops (design 2026-11-28 §2).
-- Additive and idempotent. A row is written as 'pending' before the gateway is called and then
-- becomes 'sent' or 'failed'; the plan's monthly SMS limit counts pending and sent rows.

CREATE TABLE IF NOT EXISTS core.sms_messages (
    id BIGSERIAL PRIMARY KEY,
    sms_uuid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL,
    business_uuid UUID NOT NULL,
    recipient_uuid UUID,
    phone VARCHAR(20) NOT NULL,
    message TEXT NOT NULL,
    segments INTEGER NOT NULL DEFAULT 1,
    purpose VARCHAR(30) NOT NULL,
    reference_uuid UUID,
    status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
    provider VARCHAR(30),
    provider_trxn_id VARCHAR(100),
    tracking_id VARCHAR(100),
    error TEXT,
    sent_on DATE NOT NULL,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sms_messages_tenant_day
    ON core.sms_messages (tenant_uuid, sent_on);
CREATE INDEX IF NOT EXISTS idx_sms_messages_business
    ON core.sms_messages (tenant_uuid, business_uuid, id DESC);

COMMENT ON TABLE core.sms_messages IS 'Text messages sent through the SMS gateway, one row per attempt.';
COMMENT ON COLUMN core.sms_messages.sent_on IS 'Day in Dhaka the message was attempted.';

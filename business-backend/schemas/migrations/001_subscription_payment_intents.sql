-- A subscription payment we started with the gateway. The IPN is only accepted
-- if it matches one of these rows (amount, currency) and only once (status).
CREATE TABLE IF NOT EXISTS core.subscription_payment_intents (
    id BIGSERIAL PRIMARY KEY,
    tran_id VARCHAR(100) UNIQUE NOT NULL,
    tenant_uuid UUID NOT NULL,
    user_id UUID NOT NULL,
    plan_code VARCHAR(50) NOT NULL,
    amount DECIMAL(15,2) NOT NULL CHECK (amount > 0),
    currency_code VARCHAR(3) NOT NULL DEFAULT 'BDT',
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'paid', 'failed')),
    gateway_val_id VARCHAR(100),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    paid_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_payment_intents_tenant
    ON core.subscription_payment_intents (tenant_uuid, created_at DESC);

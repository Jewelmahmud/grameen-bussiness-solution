-- Phase 4 Slice 2: Billing lifecycle (trial, renewal, grace period, subscription invoices, unused-days credit).
-- Additive and safe to re-run.

-- 1. Track billing period, trial window/one-time usage, and grace period on tenants.
ALTER TABLE core.tenants
    ADD COLUMN IF NOT EXISTS billing_period VARCHAR(10) NOT NULL DEFAULT 'monthly',
    ADD COLUMN IF NOT EXISTS trial_ends_at DATE,
    ADD COLUMN IF NOT EXISTS trial_used_at TIMESTAMP,
    ADD COLUMN IF NOT EXISTS grace_ends_at DATE;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'tenants_billing_period_check'
    ) THEN
        ALTER TABLE core.tenants
            ADD CONSTRAINT tenants_billing_period_check
            CHECK (billing_period IN ('monthly', 'annual'));
    END IF;
END $$;

-- 2. Track original price, unused-days credit applied, and action on payment intents.
ALTER TABLE core.subscription_payment_intents
    ADD COLUMN IF NOT EXISTS original_amount DECIMAL(15,2),
    ADD COLUMN IF NOT EXISTS credit_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS billing_action VARCHAR(20) NOT NULL DEFAULT 'upgrade';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'subscription_payment_intents_billing_action_check'
    ) THEN
        ALTER TABLE core.subscription_payment_intents
            ADD CONSTRAINT subscription_payment_intents_billing_action_check
            CHECK (billing_action IN ('activate', 'renew', 'upgrade', 'downgrade'));
    END IF;
END $$;

-- 3. Subscription invoices (numbered inside transactions under pg_advisory_xact_lock).
CREATE TABLE IF NOT EXISTS core.subscription_invoices (
    id BIGSERIAL PRIMARY KEY,
    invoice_uuid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    tran_id VARCHAR(100),
    plan_code VARCHAR(50) NOT NULL,
    billing_period VARCHAR(10) NOT NULL DEFAULT 'monthly'
        CHECK (billing_period IN ('monthly', 'annual')),
    billing_action VARCHAR(20) NOT NULL DEFAULT 'activate'
        CHECK (billing_action IN ('activate', 'renew', 'upgrade', 'downgrade', 'trial')),
    original_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
    credit_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
    net_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
    currency_code VARCHAR(3) NOT NULL DEFAULT 'BDT',
    status VARCHAR(20) NOT NULL DEFAULT 'paid'
        CHECK (status IN ('paid', 'void', 'refunded')),
    period_start DATE,
    period_end DATE,
    issued_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    paid_at TIMESTAMP,
    notes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_subscription_invoices_tenant
    ON core.subscription_invoices (tenant_uuid, issued_at DESC);

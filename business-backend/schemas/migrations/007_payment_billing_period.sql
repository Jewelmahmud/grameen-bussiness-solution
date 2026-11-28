-- Billing period of a subscription payment: monthly (subscription_amount) or annual (annual_amount).
-- Decides how long the paid plan runs (+1 month / +1 year). Additive and safe to re-run.
ALTER TABLE core.subscription_payment_intents
    ADD COLUMN IF NOT EXISTS billing_period VARCHAR(10) NOT NULL DEFAULT 'monthly';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'subscription_payment_intents_billing_period_check'
    ) THEN
        ALTER TABLE core.subscription_payment_intents
            ADD CONSTRAINT subscription_payment_intents_billing_period_check
            CHECK (billing_period IN ('monthly', 'annual'));
    END IF;
END $$;
